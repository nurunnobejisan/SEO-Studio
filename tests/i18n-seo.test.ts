/** WS2 PR 2a — language detection, hreflang fixtures and read-only audit rules. */

import { describe, expect, it } from "vitest";
import {
  canonicalizeBanglishToken,
  detectLanguage,
  detectMixedLanguageTitle,
  extractBanglishTokens,
  isValidBcp47,
  normalizeBanglaText,
  normalizeBanglishQuery,
  normalizeLanguageTag,
  validateHreflangCluster,
  type HreflangPage,
} from "../src/core/i18n-seo/index.ts";
import { buildSnapshotFromHtml, createSnapshot } from "../rules/html-snapshot.ts";
import { runAudit } from "../rules/index.ts";
import { classifyPageTypeForAudit } from "../chrome-extension/src/utils/pageTypeClassification.ts";
import { HREFLANG_FIXTURES } from "./fixtures/hreflang-clusters.ts";

const codes = (page: HreflangPage, cluster: ReadonlyArray<HreflangPage>) =>
  validateHreflangCluster({ page, cluster }).map((finding) => finding.code);

describe("WS2 — language detection", () => {
  it("detects English, Bengali, Banglish and mixed script from text", () => {
    expect(detectLanguage({ text: "Welcome to our hotel in Dhaka" })).toMatchObject({
      language: "en",
      script: "latin",
    });
    expect(detectLanguage({ text: "আমাদের হোটেলে স্বাগতম" })).toMatchObject({
      language: "bn",
      script: "bengali",
    });
    const banglish = detectLanguage({ text: "bhalo kemon acha, amader hotel" });
    expect(banglish).toMatchObject({ language: "bn-Latn", script: "latin" });
    expect(banglish.evidence.join(" ")).toContain("kemon");
    expect(detectLanguage({ text: "আমাদের hotel in Dhaka" })).toMatchObject({
      language: "bn",
      script: "mixed",
    });
  });

  it("does not label ordinary English copy as Banglish", () => {
    const result = detectLanguage({ text: "Bengali hotel booking in Kolkata for families" });
    expect(result.language).toBe("en");
    expect(result.evidence.join(" ")).not.toContain("romanised tokens");
  });

  it("applies html lang → Content-Language → hreflang precedence and ignores invalid tags", () => {
    const alternates = [{ lang: "en", href: "https://hotel.example.com/en" }];
    const declared = detectLanguage({
      text: "আমাদের হোটেল",
      htmlLang: "bn-IN",
      contentLanguage: "en",
      hreflangAlternates: alternates,
    });
    expect(declared).toMatchObject({ language: "bn-IN", script: "bengali" });
    expect(declared.evidence[0]).toContain("html lang");
    expect(
      detectLanguage({
        htmlLang: "en_US",
        contentLanguage: "bn",
        hreflangAlternates: alternates,
      }).language,
    ).toBe("bn");
    expect(detectLanguage({ hreflangAlternates: alternates }).language).toBe("en");
  });

  it("validates and normalizes BCP-47 tags", () => {
    expect(isValidBcp47("bn-IN")).toBe(true);
    expect(isValidBcp47("bn-Latn")).toBe(true);
    expect(isValidBcp47("x-default")).toBe(true);
    expect(isValidBcp47("en_US")).toBe(false);
    expect(isValidBcp47("bn-")).toBe(false);
    expect(normalizeLanguageTag("bn-in")).toBe("bn-IN");
    expect(normalizeLanguageTag("bn-latn-in")).toBe("bn-Latn-IN");
  });

  it("detects mixed-language titles without auto-translating", () => {
    expect(detectMixedLanguageTitle("Grand Hotel Dhaka", "en")).toBeNull();
    expect(detectMixedLanguageTitle("grand hotel স্বাগতম", "en")).toMatchObject({ script: "mixed" });
    expect(detectMixedLanguageTitle("Bhalo kemon hotel", "en")).toMatchObject({ language: "bn-Latn" });
  });
});

describe("WS2 — hreflang cluster fixtures", () => {
  it("accepts a complete reciprocal cluster", () => {
    for (const page of HREFLANG_FIXTURES.good) {
      expect(codes(page, HREFLANG_FIXTURES.good)).toEqual([]);
    }
  });

  it("reports reciprocity, x-default, BCP-47, canonical, self and duplicate problems", () => {
    expect(codes(HREFLANG_FIXTURES.missingReturn[0]!, HREFLANG_FIXTURES.missingReturn)).toContain(
      "missing_return_tag",
    );
    expect(codes(HREFLANG_FIXTURES.noXDefault[0]!, HREFLANG_FIXTURES.noXDefault)).toContain("missing_x_default");
    expect(codes(HREFLANG_FIXTURES.invalidTag[0]!, HREFLANG_FIXTURES.invalidTag)).toContain("invalid_bcp47");
    expect(codes(HREFLANG_FIXTURES.canonicalConflict[0]!, [])).toContain("canonical_conflict");
    expect(codes(HREFLANG_FIXTURES.missingSelf[0]!, [])).toContain("missing_self_reference");
    expect(codes(HREFLANG_FIXTURES.duplicateLanguage[0]!, [])).toContain("duplicate_language");
  });

  it("does not claim reciprocity without the rest of the cluster", () => {
    expect(codes(HREFLANG_FIXTURES.good[0]!, [])).toEqual([]);
  });
});

describe("WS2 — read-only extraction and audit wiring", () => {
  it("captures hreflang alternates and content-language into a PageSnapshot", () => {
    const html = `<html lang="bn"><head>
      <link href="https://hotel.example.com/en" rel="alternate stylesheet" />
      <link href="https://hotel.example.com/en" rel="alternate" hreflang="en" />
      <link rel="alternate" hreflang="bn" href="https://hotel.example.com/bn" />
      <meta http-equiv="Content-Language" content="bn" />
    </head><body>আমাদের হোটেল</body></html>`;
    const snapshot = buildSnapshotFromHtml(html, "https://hotel.example.com/bn");
    expect(snapshot.language).toBe("bn");
    expect(snapshot.contentLanguage).toBe("bn");
    expect(snapshot.hreflangAlternates).toEqual([
      { lang: "en", href: "https://hotel.example.com/en" },
      { lang: "bn", href: "https://hotel.example.com/bn" },
    ]);
    expect(detectLanguage({ text: snapshot.textContent, htmlLang: snapshot.language }).language).toBe("bn");
  });

  it("defaults optional i18n fields so older callers stay valid", () => {
    const snapshot = createSnapshot({ url: "https://hotel.example.com/" });
    expect(snapshot.hreflangAlternates).toEqual([]);
    expect(snapshot.contentLanguage).toBeNull();
  });

  it("reports hreflang and mixed-title issues but changes nothing on the page", () => {
    const report = runAudit(
      createSnapshot({
        url: HREFLANG_FIXTURES.en,
        title: "grand hotel স্বাগতম",
        language: "en",
        hreflangAlternates: [{ lang: "en_US", href: HREFLANG_FIXTURES.en }],
      }),
    );
    const ids = report.issues.map((issue) => issue.issueId);
    expect(ids).toContain("iss_hreflang_invalid_bcp47");
    expect(ids).toContain("iss_mixed_language_title");
    expect(report.issues.filter((issue) => issue.issueId.startsWith("iss_hreflang_"))).toEqual(
      expect.arrayContaining([expect.objectContaining({ fixable: false })]),
    );

    const clean = runAudit(
      createSnapshot({
        url: HREFLANG_FIXTURES.en,
        title: "Grand Hotel Dhaka",
        language: "en",
        hreflangAlternates: [...HREFLANG_FIXTURES.good[0]!.alternates],
      }),
    );
    expect(clean.issues.some((issue) => issue.issueId.startsWith("iss_hreflang_"))).toBe(false);
  });

  it("lets the extension audit payload carry language signals through the classifier bridge", () => {
    const result = classifyPageTypeForAudit(
      {
        url: HREFLANG_FIXTURES.en,
        hostname: "hotel.example.com",
        title: "Grand Hotel Dhaka",
        metaDesc: "",
        metaRobots: "index, follow",
        language: "bn",
        hreflangAlternates: [...HREFLANG_FIXTURES.good[0]!.alternates],
        contentLanguage: "bn",
        canonical: HREFLANG_FIXTURES.en,
        words: 100,
        schemas: [],
        hasViewport: true,
      },
      { textContent: "আমাদের হোটেলে স্বাগতম" },
    );
    expect(result).toHaveProperty("pageType");
  });

  it("normalizes Bangla Unicode digits, ZWJ runs, and Banglish spelling variants", () => {
    expect(normalizeBanglaText("ঢাকা   হোটেল\u200d\u200d  120\u200b")).toBe("ঢাকা হোটেল ১২০");
    expect(normalizeBanglaText("ভাড়া ১২০০ টাকা", { digitsTo: "ascii" })).toBe("ভাড়া 1200 টাকা");
    expect(normalizeBanglaText("ক\u200c\u200dয\u200d   খ", { digitsTo: "keep" })).toBe("ক\u200c\u200dয খ");

    expect(canonicalizeBanglishToken("Valo")).toBe("bhalo");
    expect(canonicalizeBanglishToken("kmn")).toBe("kemon");
    expect(extractBanglishTokens("Kmn aso? Valo thakben.")).toEqual(["kemon", "bhalo"]);

    const detectedVariant = detectLanguage({ text: "kmn valo hotel in Dhaka" });
    expect(detectedVariant.language).toBe("bn-Latn");
    expect(detectedVariant.evidence.join(" ")).toContain("kemon");
    expect(detectedVariant.evidence.join(" ")).toContain("bhalo");

    const pair = normalizeBanglishQuery("Valo hotel price 500 টাকা");
    expect(pair.normalizedBanglaDigits).toBe("Valo hotel price ৫০০ টাকা");
    expect(pair.asciiDigits).toBe("valo hotel price 500 টাকা");
    expect(pair.canonicalTokens).toContain("bhalo");
    expect(pair.banglishTokens).toEqual(["bhalo"]);
  });
});
