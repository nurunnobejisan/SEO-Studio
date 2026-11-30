/**
 * Operator Bearer Token Authentication Guard (WP1)
 *
 * Uses Web Crypto (`crypto.subtle`) so the exact same constant-time verification
 * runs in both Next.js Edge Middleware (`src/middleware.ts`) and Node route
 * handlers (`src/app/api/*`).
 */

import { readCookie, SESSION_COOKIE, verifySessionToken } from "../platform/session";

export const OPERATOR_TOKEN_ENV = "SEO_STUDIO_API_BEARER_TOKEN";

/**
 * Public, deterministic audit mode. Enabled by default (`PUBLIC_AUDIT_MODE=off`
 * disables it). It only opens the deterministic crawl + audit endpoints; model
 * calls, CMS writes, platform APIs and Drive sync stay operator-only.
 */
export const PUBLIC_AUDIT_MODE_ENV = "PUBLIC_AUDIT_MODE";
/** Set by middleware on the forwarded request; never trust it from a client. */
export const PUBLIC_AUDIT_HEADER = "x-seo-studio-public-audit";

export function isPublicAuditModeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env[PUBLIC_AUDIT_MODE_ENV]?.trim().toLowerCase() ?? "";
  return value !== "off" && value !== "false" && value !== "0";
}

/** Routes exposed without a session when public audit mode is enabled. */
export function isPublicDeterministicAuditRoute(pathname: string, method: string): boolean {
  if (!isPublicAuditModeEnabled()) return false;
  const upper = method.toUpperCase();
  const isAudit = pathname === "/api/full-audit";
  const isCrawl = pathname === "/api/tasks/site-crawl/run";
  return (isAudit && (upper === "GET" || upper === "POST")) || (isCrawl && upper === "POST");
}

/**
 * `/api/ai/test` is public only when it cannot call a model. A configured
 * `CUSTOM_MODEL_ENDPOINT` in `self` mode means the request may reach the
 * operator-owned gateway, so ordinary operator auth applies. This predicate is
 * Edge-safe: it reads env only and never imports the Node model client.
 */
export function isPublicDeterministicAiTestRoute(
  pathname: string,
  method: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (pathname !== "/api/ai/test" || method.toUpperCase() !== "POST") return false;
  if ((env.AI_MODE ?? "").trim().toLowerCase() === "deterministic") return true;
  return !(env.CUSTOM_MODEL_ENDPOINT ?? "").trim();
}

/**
 * Costly / crawl / LLM GET routes enforced in Edge Middleware in addition to
 * every non-GET/HEAD/OPTIONS `/api/*` request.
 *
 * Protected GET routes:
 * - `/api/brain`         -> invokes `runBrain` (website crawl + LLM synthesis)
 * - `/api/full-audit`    -> invokes `runFullWebsiteAudit` (crawl + GEO + checks)
 * - `/api/heading-audit` -> invokes `crawlWebsiteHeadings` (outbound crawl)
 * - `/api/image-audit`   -> invokes `crawlWebsiteImages` (outbound crawl)
 * - `/api/geo/check`     -> invokes `runGeoCheck` (outbound crawl + AI checks)
 */
export const PROTECTED_GET_ROUTE_PREFIXES: readonly string[] = [
  "/api/brain",
  "/api/full-audit",
  "/api/heading-audit",
  "/api/image-audit",
  "/api/geo/check",
];

export type OperatorAuthResult =
  | { ok: true; authenticated: boolean; mode: "token" | "session" | "dev_unconfigured" }
  | { ok: false; authenticated: false; status: 401; code: string; message: string };

async function timingSafeStringEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    globalThis.crypto.subtle.digest("SHA-256", enc.encode(a)),
    globalThis.crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

function extractBearerToken(headerValue: string | null): string {
  if (!headerValue) return "";
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

/** Returns true when `pathname` + `method` requires operator bearer authorization in middleware. */
export function requiresOperatorAuth(pathname: string, method: string): boolean {
  if (!pathname.startsWith("/api/")) return false;
  const upper = method.toUpperCase();
  if (upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS") {
    return true;
  }
  if (upper === "GET") {
    return PROTECTED_GET_ROUTE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  }
  return false;
}

/**
 * Returns true only when `SEO_STUDIO_API_BEARER_TOKEN` is configured AND the
 * request carries a matching Bearer token (constant-time comparison).
 */
export async function hasOperatorToken(req: { headers: Headers }): Promise<boolean> {
  const expected = process.env[OPERATOR_TOKEN_ENV]?.trim() ?? "";
  if (!expected) return false;
  const provided = extractBearerToken(req.headers.get("authorization"));
  if (!provided) return false;
  return timingSafeStringEqual(provided, expected);
}

/**
 * Accepts a signed `cw_session` cookie issued by `/api/platform/session` as an
 * alternative to the shared bearer token. Read-only roles never authorize API
 * writes. Web Crypto only, so this stays Edge-safe for middleware.
 */
export async function hasOperatorSession(req: { headers: Headers }): Promise<boolean> {
  try {
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    if (!token) return false;
    const principal = await verifySessionToken(token);
    return Boolean(principal && principal.role !== "viewer");
  } catch {
    // sessionSecret() throws for secrets shorter than 32 characters.
    return false;
  }
}

/**
 * Enforces operator authentication for protected API requests.
 *
 * - A valid Bearer token wins first (mode `token`).
 * - Otherwise a signed `cw_session` cookie with a non-viewer role is accepted
 *   (mode `session`). The cookie is HttpOnly + SameSite=Lax and middleware
 *   blocks cross-origin writes; no token is ever exposed to client JS.
 * - When the bearer token is unset in `NODE_ENV === "development"`: allows
 *   with a one-line warning.
 * - When neither the bearer token nor the session secret is configured in
 *   production: fails closed with `operator_auth_unconfigured`.
 * - Everything else fails closed with `401 unauthorized`.
 */
export async function requireOperator(req: { headers: Headers }): Promise<OperatorAuthResult> {
  if (await hasOperatorSession(req)) {
    return { ok: true, authenticated: true, mode: "session" };
  }

  const expected = process.env[OPERATOR_TOKEN_ENV]?.trim() ?? "";
  if (expected) {
    const provided = extractBearerToken(req.headers.get("authorization"));
    if (provided && (await timingSafeStringEqual(provided, expected))) {
      return { ok: true, authenticated: true, mode: "token" };
    }
  }

  if (await hasOperatorSession(req)) {
    return { ok: true, authenticated: true, mode: "session" };
  }

  if (!expected) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[security] SEO_STUDIO_API_BEARER_TOKEN is unset; allowing request in development mode.");
      return { ok: true, authenticated: false, mode: "dev_unconfigured" };
    }
    if (!process.env.PLATFORM_SESSION_SECRET?.trim()) {
      return {
        ok: false,
        authenticated: false,
        status: 401,
        code: "operator_auth_unconfigured",
        message:
          "Operator authentication is not configured. Set PLATFORM_SESSION_SECRET, PLATFORM_OPERATOR_TOKEN and " +
          "SEO_STUDIO_API_BEARER_TOKEN in Vercel for both Production and Preview.",
      };
    }
  }

  return {
    ok: false,
    authenticated: false,
    status: 401,
    code: "unauthorized",
    message: "Unauthorized: Invalid or missing Bearer token or operator session.",
  };
}
