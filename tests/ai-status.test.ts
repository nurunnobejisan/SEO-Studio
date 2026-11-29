import { afterEach, describe, expect, it, vi } from "vitest";
import { clearOwnModelHealthCache } from "@/core/ai/custom-model";
import { GET as aiTrainingGet } from "@/app/api/ai-training/route";
import { GET as versionGet } from "@/app/api/version/route";
import { GET as aiStatusGet } from "@/app/api/ai/status/route";
import { POST as aiTestPost } from "@/app/api/ai/test/route";
import { getAiSourceBadge, getAiStatusLabel } from "@/core/ai/status";

const ENV_SNAPSHOT = { ...process.env };
const MANAGED_KEYS = [
  "AI_MODE",
  "AI_ADAPTER_MODE",
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "VERCEL_GIT_COMMIT_SHA",
  "SEO_STUDIO_API_BEARER_TOKEN",
  "PLATFORM_SESSION_SECRET",
  "NODE_ENV",
];

const OWN_ENDPOINT = "https://models.internal.example.com/v1/chat/completions";

function testRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost:3000/api/ai/test", { method: "POST", headers });
}

function restoreEnv() {
  for (const key of MANAGED_KEYS) delete process.env[key];
  Object.assign(process.env, ENV_SNAPSHOT);
  vi.unstubAllGlobals();
  clearOwnModelHealthCache();
}

describe("status routes and cache headers", () => {
  afterEach(restoreEnv);

  it("GET /api/ai-training reports activeRulesCount without exposing rule text", async () => {
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;
    const res = await aiTrainingGet(new Request("http://localhost:3000/api/ai-training"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as {
      authenticated: boolean;
      rulesCount: number;
      activeRulesCount: number;
      rules?: unknown;
    };
    expect(json.authenticated).toBe(false);
    expect(json.rules).toBeUndefined();
    expect(typeof json.activeRulesCount).toBe("number");
    expect(json.activeRulesCount).toBeGreaterThan(0);
    expect(json.activeRulesCount).toBeLessThanOrEqual(json.rulesCount);
  });

  it("GET /api/version returns commit and builtAt with no-store", async () => {
    process.env.VERCEL_GIT_COMMIT_SHA = "abcdef1234567890";
    const res = await versionGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as { commit: string; builtAt: string };
    expect(json.commit).toBe("abcdef1234567890");
    expect(Number.isNaN(Date.parse(json.builtAt))).toBe(false);

    delete process.env.VERCEL_GIT_COMMIT_SHA;
    const localRes = await versionGet();
    expect(((await localRes.json()) as { commit: string }).commit).toBe("local");
  });
});

describe("shared AI status helper", () => {
  it("returns exactly one of the three canonical strings", () => {
    expect(getAiStatusLabel({ mode: "deterministic" })).toBe("AI: Deterministic only");
    expect(getAiStatusLabel({ mode: "self", online: false })).toBe(
      "AI: Own model · offline — deterministic mode",
    );
    expect(
      getAiStatusLabel({ mode: "self", online: true, modelId: "own-v1" }),
    ).toBe("AI: Own model (own-v1) · online");
  });

  it("never reports a hosted provider name", () => {
    for (const mode of ["self", "deterministic"] as const) {
      for (const online of [false, true]) {
        const label = getAiStatusLabel({ mode, online, modelId: "own-v1" });
        expect(label).not.toMatch(/Groq|Anthropic|Gemini|OpenRouter|Pollinations|Perplexity|OpenAI/i);
      }
    }
  });

  it("labels generation sources honestly", () => {
    expect(getAiSourceBadge("own-model")).toBe("Own model");
    expect(getAiSourceBadge("deterministic")).toBe("Deterministic");
  });
});

describe("GET /api/ai/status and POST /api/ai/test", () => {
  afterEach(restoreEnv);

  it("is deterministic-safe with no env configuration", async () => {
    for (const key of MANAGED_KEYS) delete process.env[key];
    const statusRes = await aiStatusGet();
    expect(statusRes.status).toBe(200);
    expect(statusRes.headers.get("Cache-Control")).toBe("no-store");
    const status = (await statusRes.json()) as {
      mode: string;
      configured: boolean;
      statusLabel: string;
      sourceBadge: string;
      model: string;
      health: { green: boolean };
    };
    expect(status.mode).toBe("self");
    expect(status.configured).toBe(false);
    expect(status.health.green).toBe(false);
    expect(status.statusLabel).toBe("AI: Own model · offline — deterministic mode");
    expect(status.sourceBadge).toBe("Deterministic");

    const testRes = await aiTestPost(testRequest());
    expect(testRes.status).toBe(200);
    expect(testRes.headers.get("Cache-Control")).toBe("no-store");
    const test = (await testRes.json()) as {
      source: string;
      badge: string;
      statusLabel: string;
      text: string;
      ok: boolean;
    };
    expect(test.source).toBe("deterministic");
    expect(test.badge).toBe("Deterministic");
    expect(test.statusLabel).toBe("AI: Own model · offline — deterministic mode");
    expect(test.ok).toBe(true);
    expect(test.text.length).toBeGreaterThan(0);
  });

  it("requires an operator sign-in shape when a model endpoint is configured", async () => {
    for (const key of MANAGED_KEYS) delete process.env[key];
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.CUSTOM_MODEL_ENDPOINT = OWN_ENDPOINT;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await aiTestPost(testRequest());
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    expect(body).toEqual({
      error: {
        code: "operator_auth_unconfigured",
        message: expect.stringContaining("Operator authentication is not configured"),
      },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("allows an authenticated model-backed test without contacting a hosted host", async () => {
    for (const key of MANAGED_KEYS) delete process.env[key];
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.CUSTOM_MODEL_ENDPOINT = OWN_ENDPOINT;
    process.env.SEO_STUDIO_API_BEARER_TOKEN = "operator-token-with-at-least-32-bytes";
    const fetchMock = vi.fn(async (url: unknown) => {
      const target = String(url);
      if (target.endsWith("/health")) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "ready" } }] }),
      } as unknown as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await aiTestPost(
      testRequest({ authorization: "Bearer operator-token-with-at-least-32-bytes" }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; ok: boolean };
    expect(body.source).toBe("own-model");
    expect(body.ok).toBe(true);
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).toMatch(/^https:\/\/models\.internal\.example\.com\//);
      expect(String(call[0])).not.toMatch(/openai|anthropic|generativelanguage|groq|perplexity/i);
    }
  });

  it("keeps deterministic mode public even when an endpoint is configured", async () => {
    for (const key of MANAGED_KEYS) delete process.env[key];
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.AI_MODE = "deterministic";
    process.env.CUSTOM_MODEL_ENDPOINT = OWN_ENDPOINT;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await aiTestPost(testRequest());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; badge: string };
    expect(body.source).toBe("deterministic");
    expect(body.badge).toBe("Deterministic");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
