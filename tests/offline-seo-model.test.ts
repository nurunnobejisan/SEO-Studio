import { afterEach, describe, expect, it, vi } from "vitest";
import { clearOwnModelHealthCache } from "@/core/ai/custom-model";
import {
  DEFAULT_OFFLINE_MODEL_ID,
  FullSeoBundleSchema,
  MetadataResultSchema,
  SchemaResultSchema,
  TaskExecutionEnvelopeSchema,
  deterministicClassifyPage,
  deterministicGenerateMetadata,
  deterministicSynthesizeRag,
  runOfflineSeoTask,
} from "@/core/ai/offline-seo-model";
import { GET as offlineSeoGet, POST as offlineSeoPost } from "@/app/api/ai/offline-seo/route";

const ENV_SNAPSHOT = { ...process.env };
const MANAGED_KEYS = [
  "AI_MODE",
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "SEO_STUDIO_API_BEARER_TOKEN",
  "NODE_ENV",
];

function restoreEnv(): void {
  for (const key of MANAGED_KEYS) delete process.env[key];
  Object.assign(process.env, ENV_SNAPSHOT);
  vi.unstubAllGlobals();
  clearOwnModelHealthCache();
}

describe("offline strictly-typed SEO model SDK & API route", () => {
  afterEach(restoreEnv);

  it("enforces strict Zod contracts and SERP character bounds", () => {
    expect(() =>
      MetadataResultSchema.parse({
        title: "x".repeat(61),
        metaDescription: "Valid description",
        h1: "Heading",
        focusKeyword: "keyword",
        language: "en",
      }),
    ).toThrow();

    expect(() =>
      SchemaResultSchema.parse({
        primaryType: "NotARealSchemaOrgType",
        additionalTypes: [],
        jsonLd: { "@context": "https://schema.org", "@type": "WebPage" },
        rationale: "Invalid",
      }),
    ).toThrow();

    const meta = deterministicGenerateMetadata({
      url: "https://example.com/hotels/dhaka",
      title: "An Extraordinarily Long Dhaka Boutique Hotel Title Designed To Exceed Sixty Characters Cleanly",
      brand: "Dhaka Stay",
      city: "Dhaka",
      targetLanguage: "bn-Latn",
    });
    expect(meta.title.length).toBeLessThanOrEqual(60);
    expect(meta.metaDescription.length).toBeLessThanOrEqual(160);
    expect(meta.language).toBe("bn-Latn");
  });

  it("runs deterministic offline tasks and full bundle with grounded citations", async () => {
    const cls = deterministicClassifyPage({
      url: "https://example.com/faq",
      title: "Frequently Asked Questions",
      vertical: "general",
    });
    expect(cls.pageType).toBe("faq");
    expect(cls.recommendedSchemaTypes[0]).toBe("FAQPage");

    const emptyRag = deterministicSynthesizeRag({
      url: "https://example.com/page",
      question: "What is check-in time?",
    });
    expect(emptyRag.groundedOnly).toBe(true);
    expect(emptyRag.citations).toHaveLength(0);

    const bundle = await runOfflineSeoTask({
      task: "full",
      mode: "deterministic",
      includeBanglaVariant: true,
      input: {
        url: "https://example.com/dhaka-hotel",
        title: "Dhaka Garden Hotel",
        brand: "Dhaka Garden",
        city: "Dhaka",
        vertical: "hospitality",
        bodyText: "Dhaka Garden Hotel features conference halls and quiet rooms in Dhanmondi, Dhaka.",
        ragChunks: [
          {
            id: "doc-1",
            url: "https://example.com/dhaka-hotel",
            heading: "Rooms",
            content: "Conference halls and quiet rooms are available in Dhanmondi, Dhaka.",
            score: 0.9,
          },
        ],
        question: "Where is Dhaka Garden Hotel?",
      },
    });

    const parsed = FullSeoBundleSchema.parse(bundle);
    expect(parsed.meta.provenance).toBe("deterministic-offline");
    expect(parsed.meta.offlineCapable).toBe(true);
    expect(parsed.metadataBn?.language).toBe("bn");
    expect(parsed.ragSynthesis?.citations[0]?.chunkId).toBe("doc-1");
  });

  it("GET & POST /api/ai/offline-seo enforce operator auth, strict schemas, and no-store", async () => {
    process.env.SEO_STUDIO_API_BEARER_TOKEN = "test-operator-secret";
    delete process.env.CUSTOM_MODEL_ENDPOINT;

    const getRes = await offlineSeoGet();
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");
    const statusPayload = (await getRes.json()) as { modelId: string; offlineCapable: boolean };
    expect(statusPayload.modelId).toBe(DEFAULT_OFFLINE_MODEL_ID);
    expect(statusPayload.offlineCapable).toBe(true);

    const unauthRes = await offlineSeoPost(
      new Request("http://localhost:3000/api/ai/offline-seo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "full", input: { url: "https://example.com" } }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    const badPayloadRes = await offlineSeoPost(
      new Request("http://localhost:3000/api/ai/offline-seo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-operator-secret",
        },
        body: JSON.stringify({ task: "schema_generation", input: { url: "not-a-url" } }),
      }),
    );
    expect(badPayloadRes.status).toBe(400);

    const okRes = await offlineSeoPost(
      new Request("http://localhost:3000/api/ai/offline-seo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-operator-secret",
        },
        body: JSON.stringify({
          task: "schema_generation",
          mode: "deterministic",
          input: {
            url: "https://example.com/restaurant",
            title: "Dhaka Spice Kitchen",
            brand: "Dhaka Spice",
            city: "Dhaka",
          },
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    const envelope = TaskExecutionEnvelopeSchema.parse(await okRes.json());
    expect(envelope.task).toBe("schema_generation");
    expect(envelope.meta.provenance).toBe("deterministic-offline");
  });
});
