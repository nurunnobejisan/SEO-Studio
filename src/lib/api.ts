/** Typed API & fetch helpers with operator bearer token injection for internal Next.js routes. */

export const OPERATOR_TOKEN_STORAGE_KEY = "seo_studio_api_bearer_token";

/**
 * Extracts a human-readable message from an API error body.
 *
 * Internal routes use both `{ error: "text" }` and
 * `{ error: { code, message } }`; interpolating either shape directly produces
 * `[object Object]`. Returns `undefined` when no displayable text is available,
 * so callers can supply their own fallback.
 */
export function apiErrorMessage(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;

  const error = (body as Record<string, unknown>).error;
  if (typeof error === "string") {
    return error.trim() || undefined;
  }
  if (!error || typeof error !== "object") return undefined;

  const record = error as Record<string, unknown>;
  const code = typeof record.code === "string" ? record.code.trim() : "";
  const message = typeof record.message === "string" ? record.message.trim() : "";

  if (code === "unauthorized") {
    return "You're not signed in. Open /sign-in and enter the operator token.";
  }
  if (code === "operator_auth_unconfigured") {
    const configHint =
      "Set PLATFORM_SESSION_SECRET, PLATFORM_OPERATOR_TOKEN and SEO_STUDIO_API_BEARER_TOKEN " +
      "in Vercel for both Production and Preview.";
    return message ? `${message} ${configHint}` : `Operator authentication is not configured. ${configHint}`;
  }
  return message || code || undefined;
}
/** True for 401/403 responses that require an operator sign-in (not rate limits). */
export function isAuthErrorCode(status: number, body?: unknown): boolean {
  if (status !== 401 && status !== 403) return false;
  if (!body || typeof body !== "object") return true;
  const error = (body as Record<string, unknown>).error;
  if (!error || typeof error !== "object") return true;
  const code = (error as Record<string, unknown>).code;
  return typeof code !== "string" || !code.startsWith("rate_");
}

const EXTENSION_SYNC_CONFIG_KEY = "seo_studio_api_sync_config";

/** Reads the operator bearer token saved in client config storage, if any. */
export function getOperatorToken(): string {
  if (typeof window === "undefined") return "";
  try {
    const sessionToken = window.sessionStorage?.getItem(OPERATOR_TOKEN_STORAGE_KEY)?.trim();
    if (sessionToken) return sessionToken;
  } catch {
    // Ignore storage restriction errors
  }
  try {
    const localToken = window.localStorage?.getItem(OPERATOR_TOKEN_STORAGE_KEY)?.trim();
    if (localToken) return localToken;
    const syncRaw = window.localStorage?.getItem(EXTENSION_SYNC_CONFIG_KEY);
    if (syncRaw) {
      const parsed = JSON.parse(syncRaw) as { bearerToken?: unknown };
      if (typeof parsed.bearerToken === "string" && parsed.bearerToken.trim()) {
        return parsed.bearerToken.trim();
      }
    }
  } catch {
    // Ignore storage restriction errors
  }
  return "";
}

/** Saves (or clears when empty) the operator bearer token in client storage. */
export function setOperatorToken(token: string): void {
  if (typeof window === "undefined") return;
  const trimmed = token.trim();
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      if (!store) continue;
      if (trimmed) store.setItem(OPERATOR_TOKEN_STORAGE_KEY, trimmed);
      else store.removeItem(OPERATOR_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage restriction errors
    }
  }
}

/** Returns Headers merging `Authorization: Bearer <token>` when configured. */
export function operatorAuthHeaders(initHeaders?: HeadersInit): Headers {
  const headers = new Headers(initHeaders);
  if (!headers.has("Authorization")) {
    const token = getOperatorToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return headers;
}

/** Authenticated wrapper around `fetch` for internal `/api/*` requests. */
export function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, {
    ...init,
    headers: operatorAuthHeaders(init.headers),
  });
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers = operatorAuthHeaders({ "Content-Type": "application/json" });
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(apiErrorMessage(data) || `${url} failed (${res.status})`);
  }
  return data as T;
}

export async function postFormData<T>(url: string, form: FormData): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: operatorAuthHeaders(),
    body: form,
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(apiErrorMessage(data) || `${url} failed (${res.status})`);
  }
  return data as T;
}
