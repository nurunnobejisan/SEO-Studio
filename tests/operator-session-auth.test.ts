import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { apiErrorMessage, postFormData, postJson } from "../src/lib/api";
import { requireOperator } from "../src/lib/security/operator";
import { createSessionToken, SESSION_COOKIE } from "../src/lib/platform/session";
import { POST as sessionPost } from "../src/app/api/platform/session/route";
import { middleware } from "../src/middleware";
import { resetRateLimits } from "../src/lib/security/rate-limit";

const ENV_SNAPSHOT = { ...process.env };
const OPERATOR_TOKEN = "operator-token-that-is-long-enough-1234567890";
const SESSION_SECRET = "test-session-secret-0123456789abcdef";

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

function cookieFor(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
}

function writeRequest(cookie?: string, origin = "http://localhost:3000"): NextRequest {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin,
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest("http://localhost:3000/api/property-autofill", { method: "POST", headers });
}

function guardRequest(cookie?: string): Request {
  return new Request("http://localhost:3000/api/property-autofill", {
    headers: cookie ? { cookie } : {},
  });
}

describe("operator session authentication", () => {
  beforeEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.SEO_STUDIO_API_BEARER_TOKEN = OPERATOR_TOKEN;
    process.env.PLATFORM_SESSION_SECRET = SESSION_SECRET;
    process.env.PLATFORM_OPERATOR_TOKEN = OPERATOR_TOKEN;
    resetRateLimits();
  });

  afterEach(() => {
    restoreEnv();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRateLimits();
  });

  it("accepts a valid admin cookie without a Bearer token in production", async () => {
    const cookie = cookieFor(await createSessionToken({ id: "operator", role: "admin" }));
    expect((await middleware(writeRequest(cookie))).status).toBe(200);
  });

  it("accepts a specialist session when the bearer token is unset", async () => {
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    const cookie = cookieFor(await createSessionToken({ id: "seo", role: "specialist" }));
    const auth = await requireOperator(guardRequest(cookie));
    expect(auth).toMatchObject({ ok: true, authenticated: true, mode: "session" });
  });

  it("rejects viewer, tampered and missing sessions", async () => {
    const viewer = cookieFor(await createSessionToken({ id: "reader", role: "viewer" }));
    const admin = await createSessionToken({ id: "operator", role: "admin" });
    const [payload, signature] = admin.split(".");
    const flipAt = Math.floor((payload?.length ?? 0) / 2);
    const flipped = payload?.[flipAt] === "A" ? "B" : "A";
    const tampered = cookieFor(`${payload?.slice(0, flipAt)}${flipped}${payload?.slice(flipAt + 1)}.${signature}`);

    for (const cookie of [viewer, tampered, undefined]) {
      const direct = await requireOperator(guardRequest(cookie));
      expect(direct.ok, cookie ?? "no cookie").toBe(false);
      expect((await middleware(writeRequest(cookie))).status).toBe(401);
    }
  });

  it("still blocks cross-origin writes that carry a valid cookie", async () => {
    const cookie = cookieFor(await createSessionToken({ id: "operator", role: "admin" }));
    const res = await middleware(writeRequest(cookie, "https://evil.example"));
    expect(res.status).toBe(403);
  });

  it("lets POST /api/platform/session through middleware and mints a cookie", async () => {
    const viaMiddleware = await middleware(
      new NextRequest("http://localhost:3000/api/platform/session", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "http://localhost:3000" },
      }),
    );
    expect(viaMiddleware.status).toBe(200);

    const res = await sessionPost(
      new NextRequest("http://localhost:3000/api/platform/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: OPERATOR_TOKEN }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=`);
  });

  it("reports operator_auth_unconfigured when neither env var is set in production", async () => {
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    delete process.env.PLATFORM_SESSION_SECRET;

    const direct = await requireOperator(guardRequest());
    expect(direct).toMatchObject({ ok: false, status: 401, code: "operator_auth_unconfigured" });

    const res = await middleware(writeRequest());
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("operator_auth_unconfigured");
    expect(body.error.message).toContain("PLATFORM_SESSION_SECRET");
  });

  it("never renders [object Object] for any API error shape", () => {
    const cases: unknown[] = [
      null,
      undefined,
      42,
      "oops",
      [],
      {},
      { error: null },
      { error: 42 },
      { error: { nested: { detail: "x" } } },
      { error: {} },
      { error: { code: "", message: "" } },
    ];
    for (const body of cases) {
      expect(String(apiErrorMessage(body))).not.toContain("[object Object]");
    }

    expect(apiErrorMessage({ error: "Plain failure." })).toBe("Plain failure.");
    expect(apiErrorMessage({ error: { code: "rate_limited", message: "Slow down." } })).toBe("Slow down.");
    expect(apiErrorMessage({ error: { code: "rate_limited" } })).toBe("rate_limited");
    expect(apiErrorMessage({ error: { code: "unauthorized", message: "nope" } })).toBe(
      "You're not signed in. Open /sign-in and enter the operator token.",
    );
    const unconfigured = apiErrorMessage({ error: { code: "operator_auth_unconfigured" } });
    expect(unconfigured).toContain("PLATFORM_SESSION_SECRET");
    expect(unconfigured).toContain("PLATFORM_OPERATOR_TOKEN");
    expect(unconfigured).toContain("SEO_STUDIO_API_BEARER_TOKEN");
  });

  it("surfaces readable errors from postJson and postFormData", async () => {
    const body = { error: { code: "unauthorized", message: "Unauthorized: Invalid or missing Bearer token." } };
    const response = () =>
      new Response(JSON.stringify(body), {
        status: 401,
        headers: { "content-type": "application/json" },
      });

    const expected = "You're not signed in. Open /sign-in and enter the operator token.";
    vi.stubGlobal("fetch", vi.fn(async () => response()));
    await expect(postJson("/api/property-autofill", { url: "https://www.graaho.com/" })).rejects.toThrow(expected);

    vi.stubGlobal("fetch", vi.fn(async () => response()));
    await expect(postFormData("/api/property-autofill", new FormData())).rejects.toThrow(expected);
  });
});
