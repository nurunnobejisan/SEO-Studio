/**
 * Shared outbound-host policy for server and browser clients.
 *
 * This module deliberately has no Node-only imports so it can be used by both
 * the SSRF-aware server fetch guard and the browser extension. Hosted LLM/SEO
 * API hosts are denied unconditionally: an operator env value, a test fetch
 * injection, or an audited-site redirect must never turn one into an outbound
 * target. Editorial sites on `openai.com` etc. remain auditable.
 */

export const FORBIDDEN_EGRESS_HOSTS: readonly string[] = [
  "api.openai.com",
  "api.anthropic.com",
  "api.groq.com",
  "openrouter.ai",
  // Deny the whole Google APIs domain: normalisation strips a leading `www.`,
  // so this also covers www.googleapis.com, oauth2.googleapis.com, GSC and Drive.
  "googleapis.com",
  "api.perplexity.ai",
  "api.semrush.com",
  "api.visibilitysuite.ai",
  "text.pollinations.ai",
  "api.pollinations.ai",
];

/** Normalises IPv6 brackets and a leading `www.` for host comparison. */
export function normaliseEgressHost(host: string): string {
  return host.toLowerCase().replace(/^\[|\]$/g, "").replace(/^www\./, "");
}

/** True for a hosted LLM/SEO API host (exact host or a subdomain of one). */
export function isForbiddenEgressHost(hostname: string): boolean {
  const host = normaliseEgressHost(hostname);
  if (!host) return false;
  return FORBIDDEN_EGRESS_HOSTS.some(
    (forbidden) => host === forbidden || host.endsWith(`.${forbidden}`),
  );
}

/** Rejects hosted API hosts and credentials embedded in a URL. */
export function assertSafeEgressUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("A valid absolute http(s) URL is required.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Outbound protocol not allowed: ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error("Outbound URLs must not embed credentials.");
  }
  if (isForbiddenEgressHost(url.hostname)) {
    throw new Error(
      `Outbound host is a hosted LLM/SEO API and is never allowed: ${normaliseEgressHost(url.hostname)}`,
    );
  }
  return url;
}
