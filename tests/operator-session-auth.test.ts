import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { apiErrorMessage, postFormData, postJson } from "../src/lib/api";
import { requireOperator } from "../src/lib/security/operator";
import { createSessionToken, SESSION_COOKIE } from "../src/lib/platform/session";
import { POST as sessionPost } from "../src/app/api/platform/session/route";
import { middleware } from "../src/middleware";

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

function writeRequest(cookie?: string): NextRequest {
  const headers: Record<string, string> = {
    host: "localhost:3000",
    origin: "http://localhost:3000",
  };
  if (cookie) headers.cookie = cookie;
  return new NextRequest("http://localhost:3000/api/property-autofill", { method: "POST", headers });
}

describe("operator session authentication", () => {
  beforeEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.SEO_STUDIO_API_BEARER_TOKEN = OPERATOR_TOKEN;
    process.env.PLATFORM_SESSION_SECRET = SESSION_SECRET;
    process.env.PLATFORM_OPERATOR_TOKEN = OPERATOR_TOKEN;
  });

  afterEach(() => {
    restoreEnv();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("accepts a valid signed operator session cookie via guard and middleware", async () => {
    const token = await createSessionToken({ id: "operator", role: "admin" });

    const direct = await requireOperator(
      new Request("http://localhost:3000/api/property-autofill", { headers: { cookie: cookieFor(token) } }),
    );
    expect(direct).toMatchObject({ ok: true, authenticated: true, mode: "session" });

    expect((await middleware(writeRequest(cookieFor(token)))).status).toBe(200);
  });

  it("rejects viewer, tampered, and missing sessions", async () => {
    const viewer = await createSessionToken({ id: "reader", role: "viewer" });
    const admin = await createSessionToken({ id: "operator", role: "admin" });
    const [payload, signature] = admin.split(".");
    const tampered = `${payload}.${signature?.slice(0, -2)}AA`;

    for (const cookie of [cookieFor(viewer), cookieFor(tampered), undefined]) {
      const direct = await requireOperator(
        new Request("http://localhost:3000/api/property-autofill", {
          headers: cookie ? { cookie } : {},
        }),
      );
      expect(direct.ok, cookie ?? "missing cookie").toBe(false);
      if (!direct.ok) expect(direct.status).toBe(401);
      expect((await middleware(writeRequest(cookie))).status).toBe(401);
    }
  });

  it("still blocks cross-origin writes even with a valid session", async () => {
    const token = await createSessionToken({ id: "operator", role: "admin" });
    const res = await middleware(
      new NextRequest("http://localhost:3000/api/property-autofill", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          cookie: cookieFor(token),
        },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("keeps the sign-in route reachable without a bearer token and mints a cookie", async () => {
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

  it("formats both API error shapes as readable text", () => {
    expect(apiErrorMessage({ error: "Plain text failure." })).toBe("Plain text failure.");
    expect(
      apiErrorMessage({
        error: { code: "unauthorized", message: "Unauthorized: Invalid or missing Bearer token or operator session." },
      }),
    ).toBe("Unauthorized: Invalid or missing Bearer token or operator session.");
    expect(apiErrorMessage({ error: { code: "rate_limited" } })).toBe("rate_limited");
    expect(apiErrorMessage({ error: {} }, "Request failed.")).toBe("Request failed.");
    expect(apiErrorMessage(new Error("Network down"), "Request failed.")).toBe("Network down");

    for (const body of [{ error: {} }, { error: { nested: { detail: "x" } } }, undefined, null, 42]) {
      expect(apiErrorMessage(body, "fallback")).not.toContain("[object Object]");
    }
  });

  it("postJson and postFormData surface nested errors instead of [object Object]", async () => {
    const message = "Unauthorized: Invalid or missing Bearer token or operator session.";
    const unauthorized = () =>
      new Response(JSON.stringify({ error: { code: "unauthorized", message } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });

    vi.stubGlobal("fetch", vi.fn(async () => unauthorized()));
    await expect(postJson("/api/property-autofill", { url: "https://www.graaho.com/" })).rejects.toThrow(message);

    vi.stubGlobal("fetch", vi.fn(async () => unauthorized()));
    await expect(postFormData("/api/property-autofill", new FormData())).rejects.toThrow(message);
  });
});
