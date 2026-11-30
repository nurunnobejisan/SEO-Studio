import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateClaudeTextWithSource } from "../src/core/claude";
import { clearOwnModelHealthCache } from "../src/core/ai/custom-model";
import { getAiMode, selfHostedProviderOrder } from "../src/core/ai/models";
import {
  createEmbedderFromEnv,
  createHashingEmbedder,
  createHttpEmbedder,
  EmbeddingError,
  isOwnEmbeddingsEndpoint,
} from "../ai/rag/embedder";
import { getProviderAdapters, adapterStatus } from "../src/core/visibility/adapters";

const OWN_ENDPOINT = "https://models.internal.example.com/v1/chat/completions";
const HOSTED_KEYS = {
  ANTHROPIC_API_KEY: "k",
  OPENAI_API_KEY: "k",
  GEMINI_API_KEY: "k",
  GROQ_API_KEY: "k",
  OPENROUTER_API_KEY: "k",
  PERPLEXITY_API_KEY: "k",
  SEMRUSH_API_KEY: "k",
  ENABLE_FREE_ONLINE_AI: "true",
};

const KEYS = [
  ...Object.keys(HOSTED_KEYS),
  "AI_MODE",
  "AI_ADAPTER_MODE",
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "EMBEDDINGS_ENDPOINT",
  "NODE_ENV",
] as const;

let saved: Record<string, string | undefined> = {};

function snapshot() {
  saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
}

function setEnv(entries: Record<string, string | undefined>) {
  for (const key of KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) process.env[key] = value;
  }
}

function response(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as unknown as Response;
}

beforeEach(() => clearOwnModelHealthCache());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearOwnModelHealthCache();
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved = {};
});

describe("own-model first, deterministic fallback only", () => {
  it("ignores hosted keys entirely and stays deterministic with no own endpoint", async () => {
    snapshot();
    setEnv({ ...HOSTED_KEYS, NODE_ENV: "test" });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const result = await generateClaudeTextWithSource({
      system: "s",
      prompt: "Property: Example Hotel",
      task: "metadata_generation",
    });
    expect(result.source).toBe("deterministic");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getAiMode()).toBe("self");
    expect(selfHostedProviderOrder()).toEqual(["custom-model", "deterministic"]);
  });

  it("uses the own model when healthy, without touching a hosted URL", async () => {
    snapshot();
    setEnv({ ...HOSTED_KEYS, NODE_ENV: "test", CUSTOM_MODEL_ENDPOINT: OWN_ENDPOINT });
    const fetchMock = vi.fn(async (url: unknown) =>
      String(url).includes("/health")
        ? response({ ok: true })
        : response({
            choices: [
              {
                message: {
                  content:
                    '{"title":"Example — Own title","metaDescription":"Example property described by the own model"}',
                },
              },
            ],
          }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateClaudeTextWithSource({
      system: "s",
      prompt: 'Property JSON: {"brand":"Example"}',
      task: "metadata_generation",
    });
    expect(result.source).toBe("own-model");
    expect(result.text).toContain("Own title");
    expect(fetchMock).toHaveBeenCalled();
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).toMatch(/^https:\/\/models\.internal\.example\.com\//);
    }
  });

  it("falls back to deterministic when the own gateway is red", async () => {
    snapshot();
    setEnv({ ...HOSTED_KEYS, NODE_ENV: "test", CUSTOM_MODEL_ENDPOINT: OWN_ENDPOINT });
    const fetchMock = vi.fn(async (_url: unknown) => response({ ok: false }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateClaudeTextWithSource({ system: "s", prompt: "q" });
    expect(result.source).toBe("deterministic");
    expect(fetchMock).toHaveBeenCalledTimes(1); // health only, no completion
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://models.internal.example.com/health",
    );
  });

  it("AI_MODE=deterministic never calls any model", async () => {
    snapshot();
    setEnv({
      ...HOSTED_KEYS,
      AI_MODE: "deterministic",
      AI_ADAPTER_MODE: "on",
      NODE_ENV: "test",
      CUSTOM_MODEL_ENDPOINT: OWN_ENDPOINT,
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const result = await generateClaudeTextWithSource({ system: "s", prompt: "q" });
    expect(result.source).toBe("deterministic");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(selfHostedProviderOrder()).toEqual(["deterministic"]);
  });
});

describe("embeddings default to deterministic hashing", () => {
  it("uses a stable hashing embedder with no EMBEDDINGS_ENDPOINT", () => {
    const embedder = createEmbedderFromEnv({ env: {} });
    expect(embedder.id).toMatch(/^hashing-/);
    expect(embedder.embed("same text")).toEqual(embedder.embed("same text"));
    expect(createHashingEmbedder(256).dimensions).toBe(256);
  });

  it("rejects a hosted endpoint before an injected fetch can contact it", () => {
    const fetchSpy = vi.fn();
    for (const endpoint of [
      "https://api.openai.com/v1/embeddings",
      "https://www.googleapis.com/embed",
    ]) {
      expect(
        () =>
          createHttpEmbedder(endpoint, { fetchImpl: fetchSpy as unknown as typeof fetch }),
        endpoint,
      ).toThrow(EmbeddingError);
      expect(() =>
        createEmbedderFromEnv({ env: { EMBEDDINGS_ENDPOINT: endpoint } }),
      ).toThrow(EmbeddingError);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("accepts only our own /embed endpoint, never a hosted embeddings API", () => {
    expect(
      isOwnEmbeddingsEndpoint("https://embeddings.internal.example.com/embed", { env: {} }),
    ).toBe(true);
    expect(isOwnEmbeddingsEndpoint("https://api.openai.com/v1/embeddings", { env: {} })).toBe(false);
    expect(isOwnEmbeddingsEndpoint("https://www.googleapis.com/embed", { env: {} })).toBe(false);
    expect(isOwnEmbeddingsEndpoint("http://127.0.0.1:8010/embed", { env: {} })).toBe(false);
    expect(
      isOwnEmbeddingsEndpoint("http://127.0.0.1:8010/embed", {
        env: { NODE_ENV: "test", EMBEDDINGS_ENDPOINT: "http://127.0.0.1:8010/embed" },
        devLoopbackUrl: "http://127.0.0.1:8010/embed",
      }),
    ).toBe(true);
  });
});

describe("visibility adapters never query hosted AI engines", () => {
  it("reports every provider unavailable and makes no network call", async () => {
    snapshot();
    setEnv({ ...HOSTED_KEYS, NODE_ENV: "test" });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const adapters = getProviderAdapters();
    expect(adapters.map((a) => a.id)).toEqual([
      "chatgpt",
      "claude",
      "perplexity",
      "gemini",
      "ai_overviews",
    ]);
    expect(adapterStatus().every((status) => status.configured === false)).toBe(true);
    for (const adapter of adapters) {
      const answer = await adapter.query({
        promptSet: {
          targetUrl: "https://example.com",
          brand: "Example",
          domain: "example.com",
          mode: "hotel",
          city: null,
          category: null,
          competitorDomains: [],
          prompts: [],
          generatedAt: new Date().toISOString(),
        },
        prompt: { id: "p1", text: "best example", intent: "comparison", branded: false },
      });
      expect(answer.available).toBe(false);
      expect(answer.mentioned).toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
