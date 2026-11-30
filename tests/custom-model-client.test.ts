import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CustomModelConfig,
  DEFAULT_CUSTOM_MODEL_CONFIG,
  generateGeoSummary,
  generateSeoAutoFix,
  getCustomModelConfig,
  saveCustomModelConfig,
  testCustomModelConnection,
} from "../chrome-extension/src/engine/custom-model-client";
import { isForbiddenHost } from "../chrome-extension/src/engine/egress-policy";

const OWN_ENDPOINT = "https://models.internal.example.com/v1/chat/completions";

/** Every hosted host the extension must never contact, even via bad config. */
const HOSTED_ENDPOINTS = [
  "https://api.openai.com/v1/chat/completions",
  "https://api.anthropic.com/v1/messages",
  "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent",
  "https://www.googleapis.com/drive/v3/files?key=secret",
  "https://api.groq.com/openai/v1/chat/completions",
  "https://openrouter.ai/api/v1/chat/completions",
  "https://api.perplexity.ai/chat/completions",
  "https://text.pollinations.ai/openai",
  "https://api.semrush.com/?key=secret",
  "https://api.visibilitysuite.ai/api/v1/onboarding/prompts/batch",
];

function ownConfig(overrides: Partial<CustomModelConfig> = {}): CustomModelConfig {
  return {
    ...DEFAULT_CUSTOM_MODEL_CONFIG,
    enabled: true,
    provider: "custom_rest",
    endpointId: OWN_ENDPOINT,
    apiKey: "operator_bearer_123",
    temperature: 0.2,
    maxTokens: 512,
    ...overrides,
  };
}

function openAiResponse(content: string): Record<string, unknown> {
  return { choices: [{ index: 0, message: { role: "assistant", content } }] };
}

function assertNoHostedFetch(mockFetch: ReturnType<typeof vi.fn>): void {
  for (const [calledUrl] of mockFetch.mock.calls) {
    const url = String(calledUrl);
    const hostname = new URL(url).hostname;
    expect(isForbiddenHost(hostname), `${url} must not be contacted`).toBe(false);
    expect(HOSTED_ENDPOINTS.some((hosted) => new URL(hosted).hostname === hostname)).toBe(false);
    expect(url).not.toContain("operator_bearer_123");
    expect(url).not.toContain("?");
  }
}

describe("operator-owned model client & inference router", () => {
  beforeEach(async () => {
    await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG });
  });

  describe("configuration management", () => {
    it("returns a safe default configuration", async () => {
      const config = await getCustomModelConfig();
      expect(config.enabled).toBe(false);
      // Legacy values still load from storage, but the default never selects a hosted provider.
      expect(config.provider).toBe("custom_rest");
      expect(config.endpointId).toBe("");
      expect(config.fallbackToDefault).toBe(true);
    });

    it("saves and persists an operator-owned endpoint", async () => {
      const updated = ownConfig({ endpointId: "https://models.private.example/chat/completions" });
      await saveCustomModelConfig(updated);
      const reloaded = await getCustomModelConfig();
      expect(reloaded.enabled).toBe(true);
      expect(reloaded.endpointId).toBe("https://models.private.example/chat/completions");
      expect(reloaded.apiKey).toBe("operator_bearer_123");
      expect(reloaded.temperature).toBe(0.2);
    });
  });

  describe("connection testing", () => {
    it("rejects when the endpoint is missing", async () => {
      const result = await testCustomModelConnection(ownConfig({ endpointId: "" }));
      expect(result.success).toBe(false);
      expect(result.message).toContain("Endpoint ID or URL is required");
    });

    it("uses only the OpenAI-compatible contract with the key in a header", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => openAiResponse("Hospitality SEO model ready."),
      });

      const result = await testCustomModelConnection(ownConfig(), mockFetch as unknown as typeof fetch);

      expect(result.success).toBe(true);
      expect(result.sampleOutput).toBe("Hospitality SEO model ready.");
      expect(mockFetch).toHaveBeenCalledTimes(1);
      assertNoHostedFetch(mockFetch);

      const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(calledUrl).toBe(OWN_ENDPOINT);
      expect(calledInit.method).toBe("POST");
      expect((calledInit.headers as Record<string, string>)["Authorization"]).toBe(
        "Bearer operator_bearer_123",
      );
      const body = JSON.parse(String(calledInit.body)) as Record<string, unknown>;
      expect(body.model).toBe("seo-studio-unified");
      expect(body.messages).toEqual([
        { role: "user", content: expect.stringContaining("operator-owned SEO model") },
      ]);
    });

    it("rejects hosted API URLs and legacy model names before any fetch", async () => {
      const endpoints = [
        ...HOSTED_ENDPOINTS,
        "tunedModels/hospitality-seo-v1",
        "https://api.myhotelapp.com/v1/generate?api_key=secret",
      ];
      for (const endpoint of endpoints) {
        const mockFetch = vi.fn();
        const result = await testCustomModelConnection(
          ownConfig({ endpointId: endpoint }),
          mockFetch as unknown as typeof fetch,
        );
        expect(result.success, endpoint).toBe(false);
        expect(mockFetch, endpoint).not.toHaveBeenCalled();
        expect(result.message).toContain("Model connection rejected");
      }
    });

    it("accepts a plain /chat/completions path on an operator host", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => openAiResponse("Ready"),
      });
      const endpoint = "https://models.private.example/chat/completions";
      const result = await testCustomModelConnection(
        ownConfig({ endpointId: endpoint }),
        mockFetch as unknown as typeof fetch,
      );
      expect(result.success).toBe(true);
      expect(mockFetch.mock.calls[0]?.[0]).toBe(endpoint);
      assertNoHostedFetch(mockFetch);
    });

    it("handles remote endpoint HTTP failure gracefully", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => "Model not found",
      });
      const result = await testCustomModelConnection(
        ownConfig({ endpointId: "https://models.private.example/v1/chat/completions" }),
        mockFetch as unknown as typeof fetch,
      );
      expect(result.success).toBe(false);
      expect(result.message).toContain("HTTP 404");
      assertNoHostedFetch(mockFetch);
    });

    it("handles network failure cleanly", async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error("DNS Resolution Failed"));
      const result = await testCustomModelConnection(
        ownConfig({ endpointId: "https://models.private.example/v1/chat/completions" }),
        mockFetch as unknown as typeof fetch,
      );
      expect(result.success).toBe(false);
      expect(result.message).toContain("DNS Resolution Failed");
      assertNoHostedFetch(mockFetch);
    });
  });

  describe("auto-fix routing and fallback", () => {
    it("routes to the rules engine when the model is disabled", async () => {
      await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG, enabled: false });
      const result = await generateSeoAutoFix({
        issueId: "title-len",
        hotelName: "SpringHill Suites Panama City Beachfront",
        brand: "Marriott",
      });
      expect(result.source).toBe("default_rules_engine");
      expect(result.optimalTitle).toContain("Marriott Bonvoy");
    });

    it("routes to the own model and formats an OpenAI-compatible response", async () => {
      await saveCustomModelConfig(ownConfig());
      const payload = {
        optimizedTitle: "Beachfront Hotel Panama City Beach | SpringHill Suites",
        optimizedMetaDesc: "Book direct for oceanfront suites and lazy river pool.",
        optimizedH1: "SpringHill Suites Panama City Beachfront",
        brandGuardrail: "Marriott",
      };
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => openAiResponse(JSON.stringify(payload)),
      });

      const result = await generateSeoAutoFix(
        { issueId: "title-len", hotelName: "SpringHill Suites", brand: "Marriott" },
        mockFetch as unknown as typeof fetch,
      );

      expect(result.source).toBe("custom_tuned_model");
      expect(result.optimalTitle).toBe(payload.optimizedTitle);
      expect(result.codeSnippet).toContain(payload.optimizedTitle);
      expect(result.modelIdentifier).toBe(OWN_ENDPOINT);
      assertNoHostedFetch(mockFetch);
    });

    it("ignores non-OpenAI response shapes and falls back", async () => {
      await saveCustomModelConfig(ownConfig());
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ optimizedTitle: "Hosted draft" }) }] } },
          ],
        }),
      });
      const result = await generateSeoAutoFix(
        { issueId: "title-len", hotelName: "SpringHill Suites", brand: "Marriott" },
        mockFetch as unknown as typeof fetch,
      );
      expect(result.source).toBe("default_rules_engine");
      expect(result.optimalTitle).toBe("SpringHill Suites | Marriott Bonvoy");
      assertNoHostedFetch(mockFetch);
    });

    it("falls back when the own endpoint fails", async () => {
      await saveCustomModelConfig(ownConfig());
      const mockFetch = vi.fn().mockRejectedValue(new Error("Connection Timeout (504)"));
      const result = await generateSeoAutoFix(
        {
          issueId: "meta-len",
          hotelName: "SpringHill Suites Panama City Beachfront",
          brand: "Marriott",
        },
        mockFetch as unknown as typeof fetch,
      );
      expect(result.source).toBe("default_rules_engine");
      expect(result.optimalMeta).toBeUndefined();
      expect(result.codeSnippet).toBe("");
      expect(result.description).toContain("no meta description suggestion was produced");
      assertNoHostedFetch(mockFetch);
    });

    it("produces a blank suggestion when there is no property name source", async () => {
      await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG, enabled: false });
      const result = await generateSeoAutoFix({ issueId: "title-len" });
      expect(result.source).toBe("default_rules_engine");
      expect(result.optimalTitle).toBeUndefined();
      expect(result.codeSnippet).toBe("");
      expect(result.description).toContain("no title suggestion was produced");
    });

    it("never falls back to a fabricated property, brand or URL", async () => {
      await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG, enabled: false });
      const result = await generateSeoAutoFix({ issueId: "hotel-schema" });
      expect(result.codeSnippet).toBe("");
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("SpringHill Suites Panama City Beachfront");
      expect(serialized).not.toContain("marriott.com");
      expect(serialized).not.toContain("Beachfront Resort & Spa");
    });
  });

  describe("GEO summary generation and fallback", () => {
    it("generates a default GEO summary when the model is disabled", async () => {
      await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG, enabled: false });
      const result = await generateGeoSummary({
        hotelName: "Seaside Inn",
        brand: "Independent",
        amenities: ["Free WiFi", "Heated pool"],
      });
      expect(result.source).toBe("default_rules_engine");
      expect(result.geoSummary).toContain("Seaside Inn");
      expect(result.geoSummary).toContain("Free WiFi, Heated pool");
      expect(result.geoSummary).not.toContain("official hospitality destination");
      expect(result.faqSchema).toBeUndefined();
    });

    it("returns an empty GEO summary when there is nothing to summarize", async () => {
      await saveCustomModelConfig({ ...DEFAULT_CUSTOM_MODEL_CONFIG, enabled: false });
      const result = await generateGeoSummary({ brand: "Independent" });
      expect(result.source).toBe("default_rules_engine");
      expect(result.geoSummary).toBe("");
      expect(result.faqSchema).toBeUndefined();
    });

    it("generates a GEO summary from the own model", async () => {
      await saveCustomModelConfig(ownConfig());
      const payload = {
        geoEntityBlock:
          "SpringHill Suites Panama City Beachfront is an oceanfront resort featuring 200 beachfront suites on the Gulf of Mexico.",
        faqSchema: { "@type": "FAQPage", mainEntity: [] },
      };
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => openAiResponse(JSON.stringify(payload)),
      });

      const result = await generateGeoSummary(
        {
          hotelName: "SpringHill Suites Panama City Beachfront",
          brand: "Marriott",
        },
        mockFetch as unknown as typeof fetch,
      );

      expect(result.source).toBe("custom_tuned_model");
      expect(result.geoSummary).toBe(payload.geoEntityBlock);
      expect(result.faqSchema).toEqual(payload.faqSchema);
      expect(result.modelIdentifier).toBe(OWN_ENDPOINT);
      assertNoHostedFetch(mockFetch);
    });
  });
});
