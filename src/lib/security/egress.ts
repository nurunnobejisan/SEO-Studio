/**
 * Outbound request (SSRF) protection.
 *
 * `validateTargetUrl()` performs the cheap syntactic checks (scheme, literal
 * IPs, internal hostnames). A hostname that *looks* public can still resolve to
 * loopback/private space — or a redirect can point at the cloud metadata
 * service. This module closes that gap:
 *
 *   - `assertEgressAllowed()` resolves the hostname and rejects the request if
 *     any address is private/reserved.
 *   - `safeFetch()` follows redirects manually and re-validates every hop, so
 *     an attacker-controlled `Location:` header cannot escape the allowlist.
 *
 * Node-only: import from route handlers / server code, never from a client
 * component.
 */

import dns from "node:dns/promises";
import { isPrivateOrReservedIp, UrlValidationError, validateTargetUrl } from "../../core/crawler/url";

export class EgressBlockedError extends UrlValidationError {
  constructor(message: string) {
    super(message);
    this.name = "EgressBlockedError";
  }
}

const MAX_REDIRECTS = 5;

// Shared with the browser client so an injected transport cannot bypass the
// hosted-provider denylist. Re-exported here for server-side callers/tests.
import {
  FORBIDDEN_EGRESS_HOSTS,
  assertSafeEgressUrl,
  isForbiddenEgressHost,
  normaliseEgressHost,
} from "./host-policy.ts";

const normaliseHost = normaliseEgressHost;

export {
  FORBIDDEN_EGRESS_HOSTS,
  assertSafeEgressUrl,
  isForbiddenEgressHost,
  normaliseEgressHost as normaliseHost,
};

/**
 * Hosts explicitly allowed by configuration. Only the operator-owned model and
 * embeddings endpoints are allowlisted here; hosted LLM/SEO APIs never are.
 */
export function configuredEgressHosts(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const hosts = new Set<string>();
  for (const name of ["CUSTOM_MODEL_ENDPOINT", "EMBEDDINGS_ENDPOINT"] as const) {
    const raw = env[name]?.trim();
    if (!raw) continue;
    try {
      // A hosted API injected through env must never enter the allowlist.
      hosts.add(assertSafeEgressUrl(raw).hostname.toLowerCase().replace(/^\[|\]$/g, ""));
    } catch {
      // Malformed or forbidden env values fail closed in the client that reads them.
    }
  }
  return [...hosts];
}

/** Target sites validated by `assertEgressAllowed` are allowed for that process. */
const registeredTargetHosts = new Set<string>();

export function registerEgressTarget(rawUrl: string): string {
  try {
    const host = assertSafeEgressUrl(rawUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    registeredTargetHosts.add(host);
    return host;
  } catch (err) {
    throw new EgressBlockedError((err as Error).message);
  }
}

/**
 * Enforce the outbound host allowlist: validated target sites plus the two
 * operator-configured self-hosted endpoints. Anything else (including a
 * hardcoded hosted LLM or SEO API URL) throws `EgressBlockedError`.
 */
export function assertOutboundHostAllowed(
  rawUrl: string,
  options: { allowedHosts?: Iterable<string>; env?: Record<string, string | undefined> } = {},
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new EgressBlockedError("An outbound URL is required.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new EgressBlockedError(`Outbound protocol not allowed: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new EgressBlockedError("Outbound URLs must not embed credentials.");
  }
  // Deny first: even an injected env value or a registered target that happens
  // to point at a hosted LLM/SEO API must never become an outbound request.
  try {
    assertSafeEgressUrl(rawUrl);
  } catch (err) {
    throw new EgressBlockedError((err as Error).message);
  }
  const host = normaliseHost(parsed.hostname);
  const allowed = new Set([
    ...configuredEgressHosts(options.env ?? process.env).map(normaliseHost),
    ...[...registeredTargetHosts].map(normaliseHost),
    ...[...(options.allowedHosts ?? [])].map(normaliseHost),
  ]);
  if (!allowed.has(host)) {
    throw new EgressBlockedError(`Outbound host is not allowlisted: ${host}`);
  }
  return parsed;
}

/**
 * Fetch wrapper with the allowlist enforced *before* any network call. All
 * server-side model/embedding requests go through this function; target-site
 * crawling keeps using `safeFetch` after `assertEgressAllowed` registers the host.
 */
export async function allowlistedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: SafeFetchOptions & {
    allowedHosts?: Iterable<string>;
    env?: Record<string, string | undefined>;
    allowDevLoopbackUrl?: string;
  } = {},
): Promise<{ response: Response; requestedUrl: string; finalUrl: string; redirects: string[] }> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  // Both checks are intentional: the allowlist is checked before any fetch,
  // and `safeFetch` re-checks every hop (including redirects) as it follows it.
  assertOutboundHostAllowed(url, options);
  return safeFetch(url, init, options);
}

/** True only for a dev-only exact-match loopback URL; never true in production. */
export function isDevLoopbackUrlAllowed(
  rawUrl: string,
  exactUrl: string | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = exactUrl?.trim();
  if (!expected || rawUrl.trim() !== expected) return false;
  if ((env.NODE_ENV ?? "").toLowerCase() === "production") return false;
  try {
    const parsed = new URL(expected);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      !parsed.username &&
      !parsed.password &&
      (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0")
    );
  } catch {
    return false;
  }
}

/** Resolves `hostname` and throws when any returned address is non-public. */
async function assertHostResolvesToPublicIp(hostname: string): Promise<void> {
  // A literal IP was already checked by validateTargetUrl; skip DNS.
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) {
    return;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new EgressBlockedError(`Could not resolve hostname: ${hostname}`);
  }

  if (addresses.length === 0) {
    throw new EgressBlockedError(`Could not resolve hostname: ${hostname}`);
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new EgressBlockedError(
        "That address resolves to a private or internal network and cannot be fetched.",
      );
    }
  }
}

/**
 * Validates a user-supplied URL for outbound fetching: scheme, hostname shape,
 * literal IP ranges, and DNS resolution of the hostname.
 *
 * Returns the normalized URL to fetch.
 */
export async function assertEgressAllowed(
  rawUrl: string,
  options: { allowDevLoopbackUrl?: string; env?: Record<string, string | undefined> } = {},
): Promise<string> {
  const devLoopback = isDevLoopbackUrlAllowed(
    rawUrl,
    options.allowDevLoopbackUrl,
    options.env ?? process.env,
  );
  if (devLoopback) {
    const parsed = new URL(rawUrl);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password) {
      throw new EgressBlockedError("Invalid development loopback URL.");
    }
    registerEgressTarget(rawUrl);
    return rawUrl;
  }
  const safeUrl = validateTargetUrl(rawUrl);
  if (!safeUrl) {
    throw new EgressBlockedError("A target URL is required.");
  }
  await assertHostResolvesToPublicIp(new URL(safeUrl).hostname);
  registerEgressTarget(safeUrl);
  return safeUrl;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  /** Dev-only exact-match loopback bypass (never honoured in production). */
  allowDevLoopbackUrl?: string;
  env?: Record<string, string | undefined>;
}

/**
 * SSRF-safe `fetch`: validates the initial URL and every redirect hop, follows
 * redirects manually, and caps the hop count.
 *
 * Returns the final `Response` (body unread) plus the resolved URL.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {},
): Promise<{ response: Response; requestedUrl: string; finalUrl: string; redirects: string[] }> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const devOptions = {
    allowDevLoopbackUrl: options.allowDevLoopbackUrl,
    env: options.env ?? process.env,
  };

  const requestedUrl = await assertEgressAllowed(rawUrl, devOptions);
  let currentUrl = requestedUrl;
  const redirects: string[] = [];
  const signal = init.signal ?? AbortSignal.timeout(timeoutMs);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl, {
      ...init,
      redirect: "manual",
      signal,
    });

    if (response.status < 300 || response.status >= 400) {
      return { response, requestedUrl, finalUrl: currentUrl, redirects };
    }

    const location = response.headers.get("location");
    if (!location) {
      return { response, requestedUrl, finalUrl: currentUrl, redirects };
    }

    // Discard the redirect body so the connection can be reused.
    await response.body?.cancel().catch(() => {});

    const nextUrl = new URL(location, currentUrl).toString();
    currentUrl = await assertEgressAllowed(nextUrl, devOptions);
    redirects.push(currentUrl);
  }

  throw new EgressBlockedError(`Too many redirects (limit ${maxRedirects}).`);
}

/** Reads a response body as text, capped to `maxBytes` to bound memory. */
export async function readTextCapped(response: Response, maxBytes = 2_000_000): Promise<string> {
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - total;
      const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(chunk);
      total += chunk.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(merged);
}