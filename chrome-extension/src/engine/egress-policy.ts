/**
 * Browser-side egress policy for the operator-owned model endpoint.
 *
 * The extension cannot do server-side DNS pinning, but it can enforce the
 * important product boundary: hosted LLM/SEO API hosts are never contacted,
 * credentials are never embedded in a URL, and only an OpenAI-compatible
 * `/v1/chat/completions` path is accepted.
 */

const FORBIDDEN_HOSTS = [
  "api.openai.com",
  "api.anthropic.com",
  "api.groq.com",
  "openrouter.ai",
  // Covers generativelanguage, www, oauth2, GSC and Drive API hosts (the
  // comparison normalises a leading `www.` before matching).
  "googleapis.com",
  "api.perplexity.ai",
  "api.semrush.com",
  "api.visibilitysuite.ai",
  "text.pollinations.ai",
  "api.pollinations.ai",
] as const;

function normaliseHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/^www\./, "");
}

export function isForbiddenHost(hostname: string): boolean {
  const host = normaliseHost(hostname);
  return FORBIDDEN_HOSTS.some(
    (forbidden) => host === forbidden || host.endsWith(`.${forbidden}`),
  );
}

/** True when a string points at one of the hosted API hosts (for test guards). */
export function isHostedApiEndpoint(raw: string): boolean {
  try {
    return isForbiddenHost(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/**
 * Validates the operator endpoint and returns it as a URL. Query strings and
 * fragments are rejected so an API key can never be smuggled into the URL.
 */
export function assertSafeModelEndpoint(raw: string): URL {
  const value = (raw ?? "").trim();
  if (!value) throw new Error("An OpenAI-compatible endpoint URL is required.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Model endpoint must be an absolute http(s) URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Model endpoint protocol not allowed: ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new Error("Model endpoint must not embed credentials in the URL.");
  }
  if (url.search || url.hash) {
    throw new Error("Model endpoint must not carry a query string or fragment; use the Authorization header.");
  }
  if (isForbiddenHost(url.hostname)) {
    throw new Error(`Hosted API endpoint is not allowed: ${normaliseHost(url.hostname)}`);
  }
  const path = url.pathname.replace(/\/+$/, "");
  if (!path.endsWith("/chat/completions")) {
    throw new Error("Model endpoint must be an OpenAI-compatible /v1/chat/completions URL.");
  }
  return url;
}
