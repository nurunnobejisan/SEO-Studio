import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import { requireOperator } from "../src/lib/security/operator";
import { GET as aiTrainingGet, POST as aiTrainingPost } from "../src/app/api/ai-training/route";

const ENV_SNAPSHOT = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_SNAPSHOT)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ENV_SNAPSHOT);
}

describe("WP1 — open operator access", () => {
  afterEach(() => {
    restoreEnv();
    vi.restoreAllMocks();
  });

  it("allows production requests without operator tokens when SEO_STUDIO_API_BEARER_TOKEN is unset", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    process.env.PUBLIC_AUDIT_MODE = "off";

    const req = new NextRequest("http://localhost:3000/api/full-audit", { method: "POST" });
    const res = await middleware(req);
    expect(res.status).toBe(200);

    const direct = await requireOperator(new Request("http://localhost:3000/api/ai-training"));
    expect(direct).toEqual({ ok: true, authenticated: true, mode: "open" });
  });

  it("allows same-origin and curl writes without warnings when SEO_STUDIO_API_BEARER_TOKEN is unset", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    process.env.PUBLIC_AUDIT_MODE = "off";

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const req = new NextRequest("http://localhost:3000/api/full-audit", { method: "POST" });
    const res = await middleware(req);
    expect(res.status).toBe(200);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("blocks cross-origin writes with 403 while permitting same-origin requests without bearer tokens", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;

    const sameOriginWrite = new NextRequest("http://localhost:3000/api/generate-hc", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    });
    expect((await middleware(sameOriginWrite)).status).toBe(200);

    const crossOriginWrite = new NextRequest("http://localhost:3000/api/generate-hc", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    });
    expect((await middleware(crossOriginWrite)).status).toBe(403);
  });

  it("allows crawl/LLM GET routes and all task runs in open mode", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;

    for (const path of [
      "/api/brain",
      "/api/full-audit",
      "/api/heading-audit",
      "/api/image-audit",
      "/api/geo/check",
    ]) {
      const res = await middleware(new NextRequest(`http://localhost:3000${path}`, { method: "GET" }));
      expect(res.status, path).toBe(200);
    }

    const openTaskRun = await middleware(
      new NextRequest("http://localhost:3000/api/tasks/title-meta/run", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "http://localhost:3000" },
      }),
    );
    expect(openTaskRun.status).toBe(200);
  });

  it("/api/ai-training allows GET and POST openly without bearer tokens", async () => {
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;

    const missingEnvPost = await aiTrainingPost(
      new Request("http://localhost:3000/api/ai-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: "Open Operator",
          category: "seo",
          feedbackText: "Must keep clean",
        }),
      }),
    );
    expect(missingEnvPost.status).toBe(201);

    const openGet = await aiTrainingGet(new Request("http://localhost:3000/api/ai-training"));
    expect(openGet.status).toBe(200);
    const openJson = (await openGet.json()) as Record<string, unknown>;
    expect(openJson.authenticated).toBe(true);
    expect(typeof openJson.rulesCount).toBe("number");
    expect(typeof openJson.historyCount).toBe("number");
    expect(Array.isArray(openJson.rules)).toBe(true);
    expect(Array.isArray(openJson.history)).toBe(true);
  });

  it("keeps zero-env POST /api/ai/test public and preserves CSRF and rate limiting", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    delete process.env.CUSTOM_MODEL_ENDPOINT;
    delete process.env.AI_MODE;

    const res = await middleware(
      new NextRequest("http://localhost:3000/api/ai/test", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "x-forwarded-for": "ai-test-zero-env",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-ratelimit-limit")).not.toBeNull();

    const crossOrigin = await middleware(
      new NextRequest("http://localhost:3000/api/ai/test", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          "x-forwarded-for": "ai-test-zero-env-csrf",
        },
      }),
    );
    expect(crossOrigin.status).toBe(403);
  });

  it("allows POST /api/ai/test when a model endpoint is configured even without operator token", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    process.env.CUSTOM_MODEL_ENDPOINT = "https://models.internal.example.com/v1/chat/completions";

    const res = await middleware(
      new NextRequest("http://localhost:3000/api/ai/test", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "x-forwarded-for": "ai-test-configured-open",
        },
      }),
    );
    expect(res.status).toBe(200);
  });
});
