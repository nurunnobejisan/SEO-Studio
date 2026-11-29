import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import knownSchemaTypesJson from "../schemas/known-schema-types.json";
import { gateOutput, KNOWN_SCHEMA_TYPES } from "../src/core/ai/output-gates";
import {
  generateClaudeText,
  getAdapterGateCounters,
  resetAdapterGateCounters,
} from "../src/core/claude";

const SAFE_ENDPOINT = "https://example.com/v1/chat/completions";

const ENV_KEYS = [
  "CUSTOM_MODEL_ENDPOINT",
  "CUSTOM_MODEL_ID",
  "CUSTOM_MODEL_API_KEY",
  "AI_ADAPTER_MODE",
  "AI_ADAPTER_CANARY_PCT",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_AI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "ENABLE_FREE_ONLINE_AI",
] as const;

let saved: Record<string, string | undefined> = {};

function snapshotEnv() {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
}

function setEnv(next: Record<string, string | undefined>) {
  for (const k of ENV_KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(next)) {
    if (v !== undefined) process.env[k] = v;
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as unknown as Response;
}

afterEach(() => {
  resetAdapterGateCounters();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  saved = {};
});

describe("WP3 — shared schema types and output gates", () => {
  it("loads the exact canonical schema type list shared with ml/eval/run_eval.py", () => {
    const pySource = readFileSync(path.resolve(__dirname, "../ml/eval/run_eval.py"), "utf8");
    expect(pySource).toContain("known-schema-types.json");
    expect(KNOWN_SCHEMA_TYPES.size).toBe(knownSchemaTypesJson.length);
    expect(KNOWN_SCHEMA_TYPES.has("Hotel")).toBe(true);
    expect(KNOWN_SCHEMA_TYPES.has("FAQPage")).toBe(true);
  });

  it("validates schema_generation outputs and rejects bad types or invented contact/price details", () => {
    const input = "Property: The Curtis Denver. City: Denver, CO. Address: 1405 Curtis St. Phone: 303-571-0300. Price: $199.";
    const valid = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Hotel",
      name: "The Curtis Denver",
      telephone: "303-571-0300",
      address: {
        "@type": "PostalAddress",
        streetAddress: "1405 Curtis St",
        addressLocality: "Denver",
      },
      priceRange: "$199",
    });
    expect(gateOutput("schema_generation", valid, input)).toEqual({ ok: true, failures: [] });

    expect(gateOutput("schema_generation", "not json {{{", input)).toEqual({
      ok: false,
      failures: ["invalid_json"],
    });

    const badType = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "MagicHotel",
      name: "The Curtis Denver",
    });
    const typeRes = gateOutput("schema_generation", badType, input);
    expect(typeRes.ok).toBe(false);
    expect(typeRes.failures).toContain("unknown_schema_type:MagicHotel");

    const inventedDetails = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Hotel",
      name: "The Curtis Denver",
      telephone: "555-867-5309",
      address: {
        "@type": "PostalAddress",
        streetAddress: "999 Invented Blvd",
      },
      priceRange: "$999",
    });
    const invRes = gateOutput("schema_generation", inventedDetails, input);
    expect(invRes.ok).toBe(false);
    expect(invRes.failures).toContain("invented_phone");
    expect(invRes.failures).toContain("invented_address:streetAddress");
    expect(invRes.failures).toContain("invented_price");
  });

  it("validates metadata_generation SERP budgets and brand requirements", () => {
    const input = { prompt: 'Property JSON: {"brand":"Hilton"}', brand: "Hilton" };
    const good = JSON.stringify({
      rows: [
        {
          url: "https://example.com/",
          proposedTitle: "Hilton Downtown Suites — Book Direct",
          proposedMeta: "Enjoy suites and dining at Hilton Downtown. Book direct today for member rates.",
        },
      ],
    });
    expect(gateOutput("metadata_generation", good, input)).toEqual({ ok: true, failures: [] });

    const tooWideAndNoBrand = JSON.stringify({
      title: "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW",
      metaDescription: "Too long ".repeat(30),
    });
    const badRes = gateOutput("metadata_generation", tooWideAndNoBrand, input);
    expect(badRes.ok).toBe(false);
    expect(badRes.failures).toContain("title_budget_exceeded");
    expect(badRes.failures).toContain("description_budget_exceeded");
    expect(badRes.failures).toContain("missing_brand");
  });

  it("falls back to deterministic (never a hosted chain) when the own model fails its gate", async () => {
    snapshotEnv();
    setEnv({
      NODE_ENV: "test",
      CUSTOM_MODEL_ENDPOINT: SAFE_ENDPOINT,
      CUSTOM_MODEL_ID: "own-v1",
      AI_ADAPTER_MODE: "on",
    });

    const secretPrompt = "SECRET_PROMPT_MARKER_DO_NOT_LOG";
    const badOutput = '{"@context":"https://schema.org","@type":"InvalidHallucinatedType","note":"SECRET_OWN_OUT"}';

    const fetchMock = vi.fn(async (url: unknown) =>
      String(url).includes("/health")
        ? jsonResponse({ ok: true })
        : jsonResponse({ choices: [{ message: { content: badOutput } }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const out = await generateClaudeText({
      system: "SYS",
      prompt: secretPrompt,
      task: "schema_generation",
    });

    expect(out).not.toBe(badOutput);
    expect(out).not.toContain("InvalidHallucinatedType");
    expect(out.length).toBeGreaterThan(0);
    for (const call of fetchMock.mock.calls) {
      const url = String(call[0]);
      expect(url).toContain("example.com");
      expect(url).not.toContain("api.groq.com");
    }

    const allLogs = [
      ...logSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errSpy.mock.calls.flat(),
    ].join(" ");
    expect(allLogs).not.toContain(secretPrompt);
    expect(allLogs).not.toContain("SECRET_OWN_OUT");
  });

  it("returns own-model output unchanged when its gate succeeds", async () => {
    snapshotEnv();
    setEnv({
      NODE_ENV: "test",
      CUSTOM_MODEL_ENDPOINT: SAFE_ENDPOINT,
      CUSTOM_MODEL_ID: "own-v1",
      AI_ADAPTER_MODE: "on",
      GROQ_API_KEY: "groq-test-key",
    });

    const validSchema = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Hotel",
      name: "Ocean Resort",
    });

    const fetchMock = vi.fn(async (url: unknown) =>
      String(url).includes("/health")
        ? jsonResponse({ ok: true })
        : jsonResponse({ choices: [{ message: { content: validSchema } }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await generateClaudeText({
      system: "SYS",
      prompt: "Property: Ocean Resort",
      task: "schema_generation",
    });
    expect(out).toBe(validSchema);
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain("api.groq.com");
    }
    const counters = getAdapterGateCounters();
    expect(counters["schema_generation|seo-studio-tuned:own-v1|pass"]).toBe(1);
  });
});
