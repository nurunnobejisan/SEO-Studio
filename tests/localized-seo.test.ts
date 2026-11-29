/** WS2 PR 2c — operator-authored localized generators, UI contracts and BN output gate. */

import { describe, expect, it } from "vitest";
import { classifyTask, isV1AdapterTask, TIER1_TASKS } from "../ai/router.ts";
import { gateOutput } from "../src/core/ai/output-gates.ts";
import {
  buildLocalizedHreflangRows,
  deterministicBnMetadataJson,
  generateBnMetadata,
  validateBnMetadata,
  VARIANT_BCP47,
} from "../src/core/i18n-seo/localized.ts";
import { analyzeMetaTags } from "../src/core/tools/meta-tags.ts";
import { buildHotelJsonLd } from "../src/core/tools/schema-builder.ts";
import {
  HOTEL_I18N_BN_URL,
  HOTEL_I18N_HOTEL,
  HOTEL_I18N_META,
  HOTEL_I18N_MIXED_TITLE,
  HOTEL_I18N_X_DEFAULT,
} from "./fixtures/hotel-i18n-cluster.ts";

describe("WS2 — localized hreflang and deterministic BN copy", () => {
  it("emits BCP-47 alternates plus x-default from operator URLs only", () => {
    expect(VARIANT_BCP47).toEqual({ en: "en", bn: "bn", banglish: "bn-Latn" });
    const rows = buildLocalizedHreflangRows(
      {
        en: { url: "https://hotel.example.com/en/" },
        bn: { url: HOTEL_I18N_BN_URL },
        banglish: { url: "javascript:alert(1)" },
      },
      HOTEL_I18N_X_DEFAULT
    );
    expect(rows).toEqual([
      { lang: "en", url: "https://hotel.example.com/en/" },
      { lang: "bn", url: HOTEL_I18N_BN_URL },
      { lang: "x-default", url: HOTEL_I18N_X_DEFAULT },
    ]);
  });

  it("composes deterministic metadata from supplied facts and invents nothing", () => {
    expect(generateBnMetadata({ propertyName: "Example Hotel", city: "Dhaka" }, "bn")).toEqual({
      title: "Example Hotel | Dhaka হোটেল",
      description: "Example Hotel — Dhaka।",
    });
    expect(generateBnMetadata({}, "bn")).toBeNull();
    expect(generateBnMetadata({ title: "আমাদের হোটেলে স্বাগতম" }, "bn")?.title).toBe(
      "আমাদের হোটেলে স্বাগতম"
    );
  });

  it("produces a no-AI JSON draft that passes the BN output gate", () => {
    const json = deterministicBnMetadataJson(
      { propertyName: "উদাহরণ হোটেল", city: "ঢাকা" },
      "bn"
    );
    expect(json).toBe(
      JSON.stringify({
        title: "উদাহরণ হোটেল | ঢাকা হোটেল",
        description: "উদাহরণ হোটেল — ঢাকা।",
      })
    );
    expect(gateOutput("metadata_generation_bn", json!, { prompt: "", language: "bn" })).toEqual({
      ok: true,
      failures: [],
    });
    expect(deterministicBnMetadataJson({}, "bn")).toBeNull();
  });

  it("rejects mixed-script and over-budget BN copy", () => {
    expect(validateBnMetadata(
      { title: "আমাদের হোটেলে স্বাগতম", description: "আন্তর্জাতিক মানের হোটেল" },
      "bn"
    )).toEqual([]);
    expect(validateBnMetadata({ title: HOTEL_I18N_MIXED_TITLE, description: "বাংলা হোটেল" }, "bn")).toContain(
      "Title mixes languages; keep it in one language."
    );
    const long = "আমাদের হোটেলে স্বাগতম".repeat(12);
    expect(validateBnMetadata({ title: long, description: long }, "bn")).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Title exceeds"),
        expect.stringContaining("Description exceeds"),
      ])
    );
  });
});

describe("WS2 — meta and schema generators", () => {
  it("analyzes operator-authored variants with measured budgets and emitted alternates", () => {
    const analysis = analyzeMetaTags(HOTEL_I18N_META);
    expect(analysis.variantChecks).toEqual([
      expect.objectContaining({
        lang: "bn",
        validTag: true,
        mixedTitle: false,
        titleOverBudget: false,
        descOverBudget: false,
      }),
    ]);
    expect(analysis.headHtml).toContain(`hreflang="bn" href="${HOTEL_I18N_BN_URL}"`);
    expect(analysis.headHtml).toContain('http-equiv="content-language" content="bn"');
  });

  it("builds a language-tagged en+bn Hotel cluster and rejects mixed names", () => {
    const result = buildHotelJsonLd(HOTEL_I18N_HOTEL);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.jsonObject.inLanguage).toEqual(["en", "bn"]);
    expect(result.jsonObject.name).toEqual([
      { "@value": "Example Hotel", "@language": "en" },
      { "@value": "আমাদের হোটেল", "@language": "bn" },
    ]);
    expect(result.jsonObject.description).toEqual([
      { "@value": "Operator-authored English hotel description.", "@language": "en" },
      { "@value": "আন্তর্জাতিক মানের হোটেল", "@language": "bn" },
    ]);

    const bad = buildHotelJsonLd({
      ...HOTEL_I18N_HOTEL,
      languageVariants: [{ lang: "bn", name: HOTEL_I18N_MIXED_TITLE, description: "" }],
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors["languageVariants.0.name"]).toContain("mixes languages");
  });

  it("leaves the original Hotel output unchanged when no variants are supplied", () => {
    const result = buildHotelJsonLd({ ...HOTEL_I18N_HOTEL, languageVariants: [] });
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.jsonObject.name).toBe("Example Hotel");
    expect(result.jsonObject.inLanguage).toBeUndefined();
    expect(result.jsonObject.description).toBeUndefined();
  });
});

describe("WS2 — optional BN router task and output gate", () => {
  it("routes BN metadata as Tier 1 without widening the v1 adapter allow-list", () => {
    expect(TIER1_TASKS).toContain("metadata_generation_bn");
    expect(classifyTask("metadata_generation_bn")).toBe("tier1");
    expect(isV1AdapterTask("metadata_generation_bn")).toBe(false);
  });

  it("gates BN output deterministically for script, metrics and pixel budget", () => {
    const good = JSON.stringify({
      title: "আমাদের হোটেলে স্বাগতম",
      description: "বাংলাদেশের সেরা হোটেল বুকিং",
    });
    expect(gateOutput("metadata_generation_bn", good, { prompt: "", language: "bn" })).toEqual({
      ok: true,
      failures: [],
    });
    expect(
      gateOutput(
        "metadata_generation_bn",
        JSON.stringify({ title: HOTEL_I18N_MIXED_TITLE, description: "বাংলা হোটেল" }),
        { prompt: "", language: "bn" }
      ).failures
    ).toContain("bn_mixed_script");
    expect(
      gateOutput(
        "metadata_generation_bn",
        JSON.stringify({ title: "আমাদের হোটেলে স্বাগতম", description: " traffic 10k" }),
        { prompt: "", language: "bn" }
      ).failures
    ).toContain("invented_metrics:traffic");
  });
});
