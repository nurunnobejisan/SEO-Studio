/**
 * WS2 PR 2a — language detection, Banglish heuristic, hreflang cluster
 * validation, and hreflang extraction in the fallback snapshot builder
 * (ADR-v4-00 §4 acceptance: detection with evidence, reciprocity as a cluster
 * property, declared-vs-script disagreement flagged).
 */

import { describe, expect, it } from "vitest";
import { buildSnapshotFromHtml, createSnapshot } from "../rules/html-snapshot.ts";
import type { PageSnapshot } from "../rules/types.ts";
import { htmlLangPresenceRule, htmlLangValidityRule, hreflangHygieneRule } from "../rules/universal/index.ts";
import {
  classifyScript,
  detectLanguage,
  findBanglishEvidence,
  isValidLanguageTag,
  validateHreflangCluster,
} from "../rules/multilingual/index.ts";
import type { HreflangClusterPage } from "../rules/multilingual/index.ts";

const EN_TEXT =
  "Welcome to the Grand Hotel. Our rooms feature king beds, free wifi, and a rooftop bar downtown.";
const BN_TEXT =
  "আমাদের হোটেলে স্বাগতম। এখানে রয়েছে আরামদায়ক কক্ষ, বিনামূল্যে ওয়াইফাই এবং ছাদের বার।";
const BANGLISH_TEXT =
  "Apni ekdom derun jayga e ashben. Amader hotel e room gulo shundor ar dam khub bhalo. Thakbe ar khabar sob ache.";

function page(overrides: Partial<HreflangClusterPage> & { url: string }): HreflangClusterPage {
  return overrides;
}

describe("script classification", () => {
  it("classifies pure scripts", () => {
    expect(classifyScript(EN_TEXT).script).toBe("latin");
    expect(classifyScript(EN_TEXT).bengaliRatio).toBe(0);
    expect(classifyScript(BN_TEXT).script).toBe("bengali");
    expect(classifyScript(BN_TEXT).bengaliRatio).toBeGreaterThan(0.85);
  });

  it("flags mixed scripts only when both are substantial", () => {
    // A stray Latin acronym in Bengali text stays "bengali".
    expect(classifyScript(`${BN_TEXT} SEO`).script).toBe("bengali");
    const mixed = `${BN_TEXT} ${EN_TEXT}`;
    const result = classifyScript(mixed);
    expect(result.script).toBe("mixed");
    expect(result.bengaliRatio).toBeGreaterThan(0.15);
    expect(result.bengaliRatio).toBeLessThan(0.85);
  });

  it("treats empty text as latin", () => {
    expect(classifyScript("12345 😊").script).toBe("latin");
  });
});

describe("Banglish evidence", () => {
  it("requires at least two curated tokens", () => {
    expect(findBanglishEvidence(EN_TEXT)).toEqual([]);
    expect(findBanglishEvidence(BANGLISH_TEXT).length).toBeGreaterThanOrEqual(2);
  });

  it("does not fire on English hotel vocabulary alone", () => {
    expect(findBanglishEvidence("hotel room book now best price dhaka restaurant")).toEqual([]);
  });

  it("is case-insensitive and word-boundary safe", () => {
    expect(findBanglishEvidence("AMI tumi")).toEqual(["ami", "tumi"]);
    expect(findBanglishEvidence("domain")).toEqual([]); // "ami" inside "domain" must not match
  });
});

describe("language tag validation", () => {
  it("accepts well-formed tags", () => {
    expect(isValidLanguageTag("en")).toBe(true);
    expect(isValidLanguageTag("bn-Latn")).toBe(true);
    expect(isValidLanguageTag("en-US")).toBe(true);
    expect(isValidLanguageTag("zh-Hant-TW")).toBe(true);
  });

  it("rejects malformed tags and x-default", () => {
    expect(isValidLanguageTag("")).toBe(false);
    expect(isValidLanguageTag("not a tag!")).toBe(false);
    expect(isValidLanguageTag("x-default")).toBe(false);
    expect(isValidLanguageTag("e")).toBe(false);
  });
});

describe("detectLanguage", () => {
  it("trusts a well-formed declared tag", () => {
    const result = detectLanguage({ text: EN_TEXT, htmlLang: "en-US" });
    expect(result.language).toBe("en-US");
    expect(result.script).toBe("latin");
    expect(result.confidence).toBeGreaterThanOrEqual(0.9);
    expect(result.evidence.some((entry) => entry.includes("declared"))).toBe(true);
  });

  it("derives bn from Bengali script when nothing is declared", () => {
    const result = detectLanguage({ text: BN_TEXT });
    expect(result.language).toBe("bn");
    expect(result.script).toBe("bengali");
    expect(result.evidence.some((entry) => entry.includes("Bengali-script"))).toBe(true);
  });

  it("classifies Banglish as bn-Latn with evidence tokens", () => {
    const result = detectLanguage({ text: BANGLISH_TEXT });
    expect(result.language).toBe("bn-Latn");
    expect(result.script).toBe("latin");
    expect(result.confidence).toBeLessThan(0.9);
    expect(result.evidence.some((entry) => entry.includes("romanized-Bengali"))).toBe(true);
  });

  it("flags declared tag that disagrees with script evidence", () => {
    const result = detectLanguage({ text: BN_TEXT, htmlLang: "en" });
    expect(result.language).toBe("en"); // declared wins
    expect(result.confidence).toBeLessThanOrEqual(0.55);
    expect(result.evidence.some((entry) => entry.includes("disagrees"))).toBe(true);
  });

  it("ignores a malformed declared tag and falls back to script analysis", () => {
    const result = detectLanguage({ text: BN_TEXT, htmlLang: "not a tag!" });
    expect(result.language).toBe("bn");
    expect(result.evidence.some((entry) => entry.includes("not a valid BCP-47"))).toBe(true);
  });

  it("defaults to en with modest confidence on plain Latin text", () => {
    const result = detectLanguage({ text: EN_TEXT });
    expect(result.language).toBe("en");
    expect(result.confidence).toBeLessThan(0.7);
  });

  it("records hreflang cluster membership as evidence", () => {
    const result = detectLanguage({
      text: EN_TEXT,
      hreflangAlternates: [
        { lang: "en", href: "https://example.com/" },
        { lang: "bn", href: "https://example.com/bn/" },
      ],
    });
    expect(result.evidence.some((entry) => entry.includes("hreflang cluster: en, bn"))).toBe(true);
  });
});

describe("validateHreflangCluster", () => {
  const EN = "https://example.com/";
  const BN = "https://example.com/bn/";
  const BNLATN = "https://example.com/bn-latn/";

  it("accepts a fully reciprocal cluster", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        canonical: EN,
        hreflangAlternates: [
          { lang: "en", href: EN },
          { lang: "bn", href: BN },
        ],
      }),
      page({
        url: BN,
        canonical: BN,
        hreflangAlternates: [
          { lang: "en", href: EN },
          { lang: "bn", href: BN },
        ],
      }),
    ]);
    expect(issues).toEqual([]);
  });

  it("errors on a missing reciprocal link", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        hreflangAlternates: [
          { lang: "en", href: EN }, // self-reference present, so no self-reference warning
          { lang: "bn", href: BN },
        ],
      }),
      page({ url: BN, hreflangAlternates: [] }),
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe("missing_reciprocal");
    expect(issues[0]?.severity).toBe("error");
    expect(issues[0]?.url).toBe(EN);
    expect(issues[0]?.lang).toBe("bn");
  });

  it("errors when the alternate target is outside the audited cluster", () => {
    const issues = validateHreflangCluster([
      page({ url: EN, hreflangAlternates: [{ lang: "fr", href: "https://example.fr/" }] }),
    ]);
    expect(issues.some((issue) => issue.code === "missing_reciprocal" && issue.lang === "fr")).toBe(true);
  });

  it("warns on a missing self-reference", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        hreflangAlternates: [
          { lang: "bn", href: BN },
          { lang: "en", href: BNLATN }, // points somewhere, never at itself
        ],
      }),
      page({ url: BN, hreflangAlternates: [] }),
      page({ url: BNLATN, hreflangAlternates: [] }),
    ]);
    expect(issues.some((issue) => issue.code === "missing_self_reference" && issue.url === EN)).toBe(true);
  });

  it("errors on invalid language tags but still processes the rest", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        hreflangAlternates: [
          { lang: "english", href: BN },
          { lang: "bn", href: BN },
        ],
      }),
      page({
        url: BN,
        hreflangAlternates: [
          { lang: "en", href: EN },
          { lang: "bn", href: BN },
        ],
      }),
    ]);
    expect(issues.some((issue) => issue.code === "invalid_lang_tag" && issue.lang === "english")).toBe(true);
  });

  it("warns on duplicate lang declarations", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        hreflangAlternates: [
          { lang: "bn", href: BN },
          { lang: "bn", href: "https://example.com/bn/alt/" },
        ],
      }),
      page({ url: BN, hreflangAlternates: [] }),
    ]);
    expect(issues.some((issue) => issue.code === "duplicate_lang" && issue.lang === "bn")).toBe(true);
  });

  it("errors when the canonical escapes the cluster", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        canonical: "https://cdn.example.com/strip",
        hreflangAlternates: [{ lang: "en", href: EN }],
      }),
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe("hreflang_canonical_conflict");
  });

  it("accepts a canonical pointing at a declared alternate (consolidation pattern)", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        canonical: EN,
        hreflangAlternates: [
          { lang: "en", href: EN },
          { lang: "bn", href: BN },
        ],
      }),
      page({
        url: BN,
        canonical: EN, // bn variant consolidates to the en page
        hreflangAlternates: [
          { lang: "en", href: EN },
          { lang: "bn", href: BN },
        ],
      }),
    ]);
    expect(issues).toEqual([]);
  });

  it("treats x-default as exempt from tag validation and reciprocity", () => {
    const issues = validateHreflangCluster([
      page({
        url: EN,
        canonical: EN,
        hreflangAlternates: [
          { lang: "x-default", href: EN },
          { lang: "en", href: EN },
        ],
      }),
    ]);
    expect(issues).toEqual([]);
  });

  it("ignores fragment differences in URL comparison", () => {
    const issues = validateHreflangCluster([
      page({
        url: `${EN}#top`,
        canonical: EN,
        hreflangAlternates: [{ lang: "en", href: `${EN}#top` }],
      }),
    ]);
    expect(issues).toEqual([]);
  });
});

describe("universal multilingual rules", () => {
  const NOW = "2026-03-01T12:00:00.000Z";

  function runRules(snapshotOverrides: Partial<PageSnapshot>) {
    const snapshot = createSnapshot({
      url: "https://example.com/",
      title: "Hotel",
      textContent: EN_TEXT,
      ...snapshotOverrides,
    });
    return [htmlLangPresenceRule, htmlLangValidityRule, hreflangHygieneRule].flatMap((rule) =>
      rule.evaluate({ snapshot, mode: "universal", now: NOW }),
    );
  }

  it("stays silent on a clean English page with valid hreflang", () => {
    const issues = runRules({
      language: "en",
      canonical: "https://example.com/",
      hreflangAlternates: [{ lang: "en", href: "https://example.com/" }],
    });
    expect(issues).toEqual([]);
  });

  it("flags a missing <html lang> with the detected language in the action", () => {
    const issues = runRules({ language: null });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.issueId).toBe("missing_html_lang");
    expect(issues[0]?.severity).toBe("low");
    expect(issues[0]?.context.recommendedAction).toContain("en");
  });

  it("flags a malformed declared lang as medium", () => {
    const issues = runRules({ language: "english!" });
    expect(issues.map((issue) => issue.issueId)).toContain("invalid_html_lang");
    const issue = issues.find((i) => i.issueId === "invalid_html_lang");
    expect(issue?.severity).toBe("medium");
    expect(issue?.context.currentValue).toBe("english!");
  });

  it("flags declared-vs-script mismatch as low", () => {
    const issues = runRules({ language: "en", textContent: BN_TEXT });
    expect(issues.map((issue) => issue.issueId)).toContain("html_lang_script_mismatch");
  });

  it("surfaces per-page hreflang defects with severity mapping", () => {
    const issues = runRules({
      language: "en",
      canonical: "https://cdn.example.com/elsewhere",
      hreflangAlternates: [
        { lang: "english", href: "https://example.com/en/" },
        { lang: "en", href: "https://example.com/en/" }, // self-reference absent: page is /, not /en/
      ],
    });
    const ids = issues.map((issue) => issue.issueId);
    expect(ids).toContain("hreflang_invalid_lang_tag");
    expect(ids).toContain("hreflang_hreflang_canonical_conflict");
    expect(ids).toContain("hreflang_missing_self_reference");
    // Reciprocity is never judged from a single page.
    expect(ids).not.toContain("hreflang_missing_reciprocal");
  });

  it("is silent when no hreflang alternates are declared", () => {
    const issues = runRules({ language: "en", hreflangAlternates: null });
    expect(issues).toEqual([]);
  });
});

describe("hreflang extraction in buildSnapshot", () => {
  it("parses rel=alternate hreflang links", () => {
    const html = `<!doctype html><html lang="bn"><head>
      <title>হোটেল</title>
      <link rel="canonical" href="https://example.com/bn/">
      <link rel="alternate" hreflang="en" href="https://example.com/">
      <link rel="alternate" hreflang="x-default" href="https://example.com/">
      <link rel="stylesheet" href="style.css">
    </head><body>${BN_TEXT}</body></html>`;
    const snapshot = buildSnapshotFromHtml(html, "https://example.com/bn/");
    expect(snapshot.language).toBe("bn");
    expect(snapshot.hreflangAlternates).toEqual([
      { lang: "en", href: "https://example.com/" },
      { lang: "x-default", href: "https://example.com/" },
    ]);
  });

  it("returns null when no hreflang links are declared", () => {
    const html = `<!doctype html><html lang="en"><head><title>Hotel</title></head><body>${EN_TEXT}</body></html>`;
    const snapshot = buildSnapshotFromHtml(html, "https://example.com/");
    expect(snapshot.hreflangAlternates).toBeNull();
  });

  it("does not treat rel=alternate media/print links as hreflang", () => {
    const html = `<!doctype html><html><head><title>x</title>
      <link rel="alternate" type="application/rss+xml" href="feed.xml">
    </head><body>${EN_TEXT}</body></html>`;
    const snapshot = buildSnapshotFromHtml(html, "https://example.com/");
    expect(snapshot.hreflangAlternates).toBeNull();
  });
});
