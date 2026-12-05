import dns from "node:dns/promises";
import { safeFetch, readTextCapped, EgressBlockedError } from "@/lib/security/egress";
import type { ValidityResult, ValidityStatus } from "./types";

const USER_AGENT =
  "Mozilla/5.0 (compatible; SEOStudioBot/1.0; +https://localhost/seo-studio) AppleWebKit/537.36 (KHTML, like Gecko)";
const TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 256_000;
const MIN_CONTENT_CHARS = 120;
const MIN_TEXT_TOKENS = 20;

const PARKED_PATTERNS = [
  /\bdomain\s+(is\s+)?(for\s+sale|parked|available)\b/i,
  /\bbuy\s+this\s+domain\b/i,
  /\bthis\s+domain\s+(may\s+be|is)\s+for\s+sale\b/i,
  /\bparked\s+free\b/i,
  /\bsedoparking\b/i,
  /\bdan\.com\b/i,
  /\bgodaddy\b.*\bdomain\b/i,
  /\bnamecheap\b.*\bparking\b/i,
  /\bunder\s+construction\b/i,
  /\bcoming\s+soon\b/i,
  /\bdefault\s+web\s+site\s+page\b/i,
  /\bapache2?\s+default\s+page\b/i,
  /\bnginx\s+default\b/i,
  /\biis\s+windows\s+server\b/i,
  /\bwelcome\s+to\s+nginx\b/i,
  /\bfuture\s+home\s+of\s+something\s+quite\s+cool\b/i,
];

const CHALLENGE_PATTERNS = [
  /\bjust\s+a\s+moment\b/i,
  /\battention\s+required\b/i,
  /\benable\s+javascript\s+and\s+cookies\b/i,
  /\bcloudflare\b/i,
  /\bcf-browser-verification\b/i,
  /\baccess\s+denied\b/i,
  /\brequest\s+blocked\b/i,
  /\bbot\s+detection\b/i,
  /\bakamai\b/i,
  /\bincapsula\b/i,
  /\bperimeterx\b/i,
  /\bverify\s+you\s+are\s+human\b/i,
];

export function looksLikeParkedOrPlaceholder(html: string, title: string, text: string): string | null {
  const hay = `${title}\n${text.slice(0, 4000)}`.toLowerCase();
  for (const pattern of PARKED_PATTERNS) {
    if (pattern.test(hay)) return `Parked/default/placeholder page detected (${pattern.source}).`;
  }
  // Very thin page with little real text
  const compact = text.replace(/\s+/g, " ").trim();
  const tokens = compact.split(/\s+/).filter(Boolean);
  if (compact.length < MIN_CONTENT_CHARS || tokens.length < MIN_TEXT_TOKENS) {
    // but only if there's also no meaningful title/structure
    const hasTitle = title.trim().length >= 10;
    if (!hasTitle || compact.length < 40) {
      return `Near-empty page (${compact.length} chars, ${tokens.length} tokens).`;
    }
  }
  return null;
}

export function looksLikeBotChallenge(status: number, html: string, text: string): boolean {
  if (![401, 403, 429, 503].includes(status)) return false;
  const hay = `${html.slice(0, 8000)}\n${text.slice(0, 2000)}`;
  return CHALLENGE_PATTERNS.some((p) => p.test(hay)) || html.length < 20_000;
}

function extractHtmlSignals(html: string): { title: string; text: string; hasHtml: boolean } {
  const hasHtml = /<html|<!doctype html|<body|<head/i.test(html);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? "").replace(/\s+/g, " ").trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return { title, text, hasHtml };
}

class DnsSystemError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "DnsSystemError";
    this.code = code;
  }
}

async function dnsResolves(domain: string): Promise<boolean> {
  try {
    const results = await dns.lookup(domain, { all: true, verbatim: true });
    return results.length > 0;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code ?? "";
    // System/network resolver failures should not be reported as "domain invalid".
    if (["EAI_AGAIN", "ENETUNREACH", "ENETDOWN", "EHOSTUNREACH"].includes(code)) {
      throw new DnsSystemError(`DNS lookup failed: ${code}`, code);
    }
    return false;
  }
}

async function fetchOnce(url: string): Promise<{ ok: boolean; status: number; html: string; finalUrl: string; contentType: string; error?: string }> {
  try {
    const { response, finalUrl } = await safeFetch(url, {
      method: "GET",
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.8",
      },
    }, { timeoutMs: TIMEOUT_MS, maxRedirects: 5 });
    const contentType = response.headers.get("content-type") ?? "";
    const html = await readTextCapped(response, MAX_HTML_BYTES);
    return { ok: response.ok, status: response.status, html, finalUrl, contentType };
  } catch (err) {
    return { ok: false, status: 0, html: "", finalUrl: url, contentType: "", error: (err as Error).message };
  }
}

function isHtmlContentType(contentType: string, html: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/xhtml+xml")) return true;
  if (!ct) return /<html|<!doctype html|<body|<head/i.test(html);
  return false;
}

export async function checkDomainValidity(domain: string): Promise<ValidityResult> {
  const normalized = domain.trim().toLowerCase();
  if (!normalized || /\s/.test(normalized)) {
    return { domain: normalized, status: "invalid", reason: "Invalid domain." };
  }

  let resolves = false;
  try {
    resolves = await dnsResolves(normalized);
  } catch (err) {
    const code = (err as DnsSystemError).code ?? (err as Error).message;
    return { domain: normalized, status: "invalid", reason: `Could not verify website: ${String(code)}` };
  }
  if (!resolves) {
    return { domain: normalized, status: "invalid", reason: "DNS did not resolve." };
  }

  const attempts = [`https://${normalized}/`, `http://${normalized}/`];
  let lastError: string | null = null;
  let sawUnverifiedBlock = false;
  let lastStatus = 0;
  let lastFinalUrl = "";

  for (const url of attempts) {
    const res = await fetchOnce(url);
    lastStatus = res.status || lastStatus;
    lastFinalUrl = res.finalUrl || lastFinalUrl;

    if (res.error) {
      lastError = res.error;
      // If blocked by our egress guard, treat as invalid (unsafe target).
      if (res.error.includes("private or internal") || res.error.includes("not allowed")) {
        return { domain: normalized, status: "invalid", reason: `Blocked by safety policy: ${res.error}` };
      }
      // connection/DNS-ish/timeout errors: try next scheme, then decide
      continue;
    }

    const { title, text, hasHtml } = extractHtmlSignals(res.html);
    const htmlish = isHtmlContentType(res.contentType, res.html) || hasHtml;

    if ([401, 403, 429, 503].includes(res.status)) {
      if (looksLikeBotChallenge(res.status, res.html, text) || resolves) {
        sawUnverifiedBlock = true;
        // don't return yet? a http attempt might succeed, but usually not; keep as unverified candidate
        continue;
      }
    }

    if (res.status >= 400) {
      // 404/5xx etc - invalid unless we got a challenge-like block; try next scheme only for transport cases
      lastError = `HTTP ${res.status}`;
      if (res.status === 404 || res.status >= 500) {
        // for 5xx we can try http fallback; if both fail mark invalid.
        continue;
      }
      continue;
    }

    if (!htmlish) {
      lastError = `Non-HTML content-type (${res.contentType || "unknown"}).`;
      continue;
    }

    const parkedReason = looksLikeParkedOrPlaceholder(res.html, title, text);
    if (parkedReason) {
      return { domain: normalized, status: "invalid", reason: parkedReason, httpStatus: res.status, finalUrl: res.finalUrl };
    }

    // Real HTML page with content.
    const compact = text.replace(/\s+/g, " ").trim();
    const tokens = compact.split(/\s+/).filter(Boolean);
    if (compact.length < 40 || tokens.length < 8) {
      return { domain: normalized, status: "invalid", reason: `Near-empty page (${compact.length} chars).`, httpStatus: res.status, finalUrl: res.finalUrl };
    }

    return { domain: normalized, status: "valid", reason: `HTTP ${res.status} HTML page.`, httpStatus: res.status, finalUrl: res.finalUrl };
  }

  if (sawUnverifiedBlock) {
    return {
      domain: normalized,
      status: "unverified",
      reason: `HTTP ${lastStatus || "blocked"} / bot challenge, but DNS resolves.`,
      httpStatus: lastStatus || undefined,
      finalUrl: lastFinalUrl || undefined,
    };
  }

  return {
    domain: normalized,
    status: "invalid",
    reason: lastError ? `Could not verify website: ${lastError}` : "Could not verify website.",
    httpStatus: lastStatus || undefined,
    finalUrl: lastFinalUrl || undefined,
  };
}

export interface ValidityCheckOptions {
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
}

export async function checkDomainsValidity(
  domains: string[],
  options: ValidityCheckOptions = {},
): Promise<Map<string, ValidityResult>> {
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 5, 10));
  const unique = [...new Set(domains.map((d) => d.trim().toLowerCase()).filter(Boolean))];
  const results = new Map<string, ValidityResult>();
  let index = 0;
  let done = 0;

  async function worker() {
    while (index < unique.length) {
      const current = unique[index++];
      try {
        const result = await checkDomainValidity(current);
        results.set(current, result);
      } catch (err) {
        results.set(current, {
          domain: current,
          status: "invalid",
          reason: `Validity check error: ${(err as Error).message}`,
        });
      }
      done += 1;
      options.onProgress?.(done, unique.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length) }, () => worker()));
  return results;
}

export function isOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH|offline|network/i.test(msg);
}

export function validityNotCheckedResult(domain: string): ValidityResult {
  return {
    domain: domain.trim().toLowerCase(),
    status: "unverified",
    reason: "Validity not checked (network unavailable).",
  };
}
