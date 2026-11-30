/**
 * Operator Bearer Token Authentication Guard (WP1)
 *
 * Uses Web Crypto (`crypto.subtle`) so the exact same constant-time verification
 * runs in both Next.js Edge Middleware (`src/middleware.ts`) and Node route
 * handlers (`src/app/api/*`).
 */

import { readCookie, SESSION_COOKIE, verifySessionToken } from "../platform/session";

export const OPERATOR_TOKEN_ENV = "SEO_STUDIO_API_BEARER_TOKEN";
export const PUBLIC_AUDIT_MODE_ENV = "SEO_STUDIO_PUBLIC_AUDIT_MODE";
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
 * `/api/ai/test` is public only when it cannot call a model.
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
  | { ok: true; authenticated: boolean; mode: "token" | "session" | "dev_unconfigured" | "open" }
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
export function requiresOperatorAuth(_pathname: string, _method: string): boolean {
  return false;
}

/**
 * Open/no-auth mode: operator token gate is disabled.
 */
export async function hasOperatorToken(_req: { headers: Headers }): Promise<boolean> {
  return true;
}

/**
 * Accepts a signed `cw_session` cookie issued by `/api/platform/session` as an
 * alternative to the shared bearer token. Read-only roles never authorize API
 * writes. Web Crypto only, so this stays Edge-safe for middleware.
 */
async function hasOperatorSession(req: { headers: Headers }): Promise<boolean> {
  try {
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    if (!token) return false;
    const principal = await verifySessionToken(token);
    return Boolean(principal && principal.role !== "viewer");
  } catch {
    return false;
  }
}

/**
 * Open/no-auth mode: all operator routes are accessible without a token.
 */
export async function requireOperator(_req: { headers: Headers }): Promise<OperatorAuthResult> {
  return { ok: true, authenticated: true, mode: "open" };
}
