import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelRegistryShape } from "@/core/ai/custom-model";

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as unknown as Response;
}
import {
  CustomModelError,
  callCustomModel,
  clearOwnModelHealthCache,
  deterministicText,
  getCustomModelSettings,
  isCustomModelConfigured,
  isRegistryModelSelectable,
  isSafeModelEndpoint,
  requestCompletion,
  validateModelOutput,
} from "@/core/ai/custom-model";
import { generateClaudeTextWithSource, getActiveAiProviderLabel } from "@/core/claude";

const ENV_KEYS = [
  "AI_MODE",
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "AI_ADAPTER_MODE",
  "AI_ADAPTER_CANARY_PCT",
] as const;
let saved: Record<string, string | undefined> = {};

function setEnv(next: Record<string, string | undefined>) {
  for (const k of ENV_KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(next)) if (v !== undefined) process.env[k] = v;
}

afterEach(() => {
  clearOwnModelHealthCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  saved = {};
});

function snapshot() {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
}

describe("self-hosted custom model", () => {
  it("is unconfigured by default and fail-closed on unsafe endpoints", () => {
    snapshot();
    setEnv({});
    expect(getCustomModelSettings().model).toBe("seo-studio-unified");
    expect(isCustomModelConfigured()).toBe(false);
    setEnv({ CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions" });
    expect(isSafeModelEndpoint("https://model.example.com/v1/chat/completions")).toBe(true);
    expect(isSafeModelEndpoint("http://169.254.169.254/v1/chat/completions")).toBe(false);
    expect(isSafeModelEndpoint("https://model.example.com/v1/chat/completions?key=secret")).toBe(false);
    expect(isCustomModelConfigured({ CUSTOM_MODEL_ENDPOINT: "http://127.0.0.1:8000/v1/chat/completions", NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
  });

  it("calls the own endpoint with OpenAI shape and returns own-model source", async () => {
    snapshot();
    setEnv({ CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions", CUSTOM_MODEL_ID: "own-v1", CUSTOM_MODEL_API_KEY: "k" });
    const fetchImpl = vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).includes("/health")) return jsonResponse({ ok: true, upstreamConfigured: true });
      return jsonResponse({ choices: [{ message: { content: "{\"title\":\"T\",\"metaDescription\":\"D\"}" } }] });
    });
    const res = await callCustomModel({
      system: "sys",
      prompt: "prompt",
      maxTokens: 128,
      task: "metadata_generation",
      fetchImpl: fetchImpl as FetchImpl,
      healthFetchImpl: fetchImpl as FetchImpl,
      env: process.env,
    });
    expect(res.source).toBe("own-model");
    expect(res.text).toContain("title");
    const post = fetchImpl.mock.calls.find((c) => String(c[0]).includes("chat/completions"));
    expect(post).toBeTruthy();
    const init = post![1] as RequestInit;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer k");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("own-v1");
    expect(body.max_tokens).toBe(128);
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("retries a 5xx exactly once and applies a timeout even to injected fetches", async () => {
    snapshot();
    setEnv({ CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions" });
    const calls: Array<RequestInit | undefined> = [];
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      calls.push(init);
      return jsonResponse({}, 503);
    });
    await expect(
      requestCompletion({
        system: "s",
        prompt: "p",
        maxTokens: 64,
        fetchImpl: fetchImpl as FetchImpl,
        env: process.env,
      }),
    ).rejects.toBeInstanceOf(CustomModelError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const init of calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("rejects a hosted endpoint injected through fetch before any call", async () => {
    snapshot();
    setEnv({ CUSTOM_MODEL_ENDPOINT: "https://api.openai.com/v1/chat/completions" });
    const fetchImpl = vi.fn();
    await expect(
      requestCompletion({
        system: "s",
        prompt: "p",
        maxTokens: 64,
        fetchImpl: fetchImpl as FetchImpl,
        env: process.env,
      }),
    ).rejects.toBeInstanceOf(CustomModelError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("falls back deterministically on 5xx, invalid JSON, gate failure, or unhealthy endpoint", async () => {
    snapshot();
    setEnv({ CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions" });
    const bad = vi.fn(async (url: string) => {
      if (String(url).includes("/health")) return jsonResponse({ ok: true });
      return jsonResponse({}, 503);
    });
    const r1 = await callCustomModel({ system: "s", prompt: "brand: X", maxTokens: 64, task: "metadata_generation", fetchImpl: bad as FetchImpl, healthFetchImpl: bad as FetchImpl, env: process.env });
    expect(r1.source).toBe("deterministic");
    expect(r1.text).toContain("X");

    const invalid = vi.fn(async (url: string) => {
      if (String(url).includes("/health")) return jsonResponse({ ok: true });
      return jsonResponse({ choices: [{ message: { content: "not json" } }] });
    });
    const r2 = await callCustomModel({ system: "s", prompt: "brand: X", maxTokens: 64, task: "metadata_generation", fetchImpl: invalid as FetchImpl, healthFetchImpl: invalid as FetchImpl, env: process.env });
    expect(r2.source).toBe("deterministic");

    const down = vi.fn(async () => jsonResponse({ ok: false }, 503));
    const r3 = await callCustomModel({ system: "s", prompt: "brand: X", maxTokens: 64, task: "metadata_generation", fetchImpl: down as FetchImpl, healthFetchImpl: down as FetchImpl, env: process.env });
    expect(r3.source).toBe("deterministic");
  });

  it("never calls network when endpoint is unsafe or AI_MODE=deterministic", async () => {
    snapshot();
    const fetchImpl = vi.fn();
    setEnv({ AI_MODE: "deterministic", CUSTOM_MODEL_ENDPOINT: "https://model.example.com/v1/chat/completions" });
    const r = await callCustomModel({ system: "s", prompt: "p", maxTokens: 64, fetchImpl: fetchImpl as FetchImpl, healthFetchImpl: fetchImpl as FetchImpl, env: process.env });
    expect(r.source).toBe("deterministic");
    expect(fetchImpl).not.toHaveBeenCalled();

    setEnv({ AI_MODE: "self", CUSTOM_MODEL_ENDPOINT: "http://169.254.169.254/v1" });
    const r2 = await callCustomModel({ system: "s", prompt: "p", maxTokens: 64, fetchImpl: fetchImpl as FetchImpl, healthFetchImpl: fetchImpl as FetchImpl, env: process.env });
    expect(r2.source).toBe("deterministic");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("validates JSON-mode outputs with zod/gates and rejects invented facts", () => {
    const ok = validateModelOutput('{"@context":"https://schema.org","@type":"Hotel","name":"A"}', "schema_generation", "Property: A", "A");
    expect(ok.success).toBe(true);
    const bad = validateModelOutput('{"@context":"https://schema.org","@type":"Magic","name":"A"}', "schema_generation", "Property: A", "A");
    expect(bad.success).toBe(false);
  });

  it("rejects retired/non-ready registry model ids", () => {
    expect(isRegistryModelSelectable("gemini-1.5-flash-002")).toBe(false);
    expect(isRegistryModelSelectable("seo-studio-unverified", { models: [{ modelId: "seo-studio-unverified", status: "unverified" }] } as ModelRegistryShape)).toBe(false);
  });

  it("exposes self-hosted status labels", () => {
    snapshot();
    setEnv({ AI_MODE: "deterministic" });
    expect(getActiveAiProviderLabel()).toBe("AI: Deterministic only");
    setEnv({});
    expect(getActiveAiProviderLabel()).toBe("AI: Own model · offline — deterministic mode");
  });

  it("generateClaudeTextWithSource returns deterministic when no model", async () => {
    snapshot();
    setEnv({});
    const r = await generateClaudeTextWithSource({ system: "s", prompt: "brand: Hotel", task: "metadata_generation" });
    expect(r.source).toBe("deterministic");
    expect(r.text.length).toBeGreaterThan(0);
  });
});

describe("deterministicText", () => {
  it("is grounded and never invents measurements", () => {
    const text = deterministicText({ task: "metadata_generation", prompt: "brand: Test Hotel, city: Austin", brand: "Test Hotel" });
    expect(text).toContain("Test Hotel");
    expect(text).not.toMatch(/\d+\s*%|\$\d+|#1 ranking/i);
  });
});
