import { describe, expect, it } from "vitest";
import {
  analyzeOnPage,
  buildPromptSuggestions,
  scorePromptCoverage,
  tokenize,
  topTerms,
  withTopTerms,
  type PageFieldsForAnalysis,
} from "@/lib/native/onpage-analysis";

const hotelPage: PageFieldsForAnalysis = {
  title: "Best Boutique Hotels in Dhaka — Gulshan Heights",
  metaDescription: "Family-run boutique hotel in Gulshan, Dhaka with rooftop breakfast and airport transfer.",
  headings: [
    { level: 1, text: "Best boutique hotels in Dhaka" },
    { level: 2, text: "Rooms with rooftop breakfast" },
    { level: 2, text: "Frequently asked questions" },
  ],
  wordCount: 1200,
  internalLinks: ["https://example.com/rooms", "https://example.com/offers", "https://example.com/rooms"],
  externalLinks: ["https://www.google.com/maps", "https://facebook.com/examplehotel", "https://google.com/reviews"],
  jsonLd: [
    JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "Hotel", name: "Gulshan Heights", streetAddress: "House 12, Road 5, Gulshan" },
        { "@type": "FAQPage" },
      ],
    }),
  ],
  plainText:
    "Gulshan Heights boutique hotel in Dhaka offers rooftop breakfast family rooms airport transfer and guided city tours. Dhaka hotel guests love the quiet Gulshan location near restaurants.",
  language: "en",
};

const hotelHtml = `<html lang="en"><body>
<a href="tel:+8801700000000">Call us</a>
<a href="mailto:stay@example.com">Email</a>
<span itemprop="streetAddress">House 12, Road 5, Gulshan</span>
</body></html>`;

describe("native on-page analysis (zero-key, pure code)", () => {
  it("extracts measured on-page signals without any provider metrics", () => {
    const analysis = analyzeOnPage(hotelPage, hotelHtml);
    expect(analysis.title).toContain("Boutique Hotels in Dhaka");
    expect(analysis.internalLinkCount).toBe(3);
    expect(analysis.externalLinkCount).toBe(3);
    expect(analysis.externalHosts).toContainEqual({ host: "google.com", count: 2 });
    expect(analysis.schemaTypes).toEqual(expect.arrayContaining(["Hotel", "FAQPage"]));
    expect(analysis.phones).toEqual(["+8801700000000"]);
    expect(analysis.emails).toEqual(["stay@example.com"]);
    expect(analysis.hasStreetAddress).toBe(true);
    // Honest labelling: no volume/ranking-style fields are ever produced.
    expect(Object.keys(analysis)).not.toContain("searchVolume");
    expect(Object.keys(analysis)).not.toContain("keywordDifficulty");
  });

  it("ranks deterministic term frequencies including bigrams", () => {
    const terms = topTerms(hotelPage.plainText, 10);
    expect(terms.map((t) => t.term)).toContain("dhaka");
    expect(terms.map((t) => t.term)).toContain("gulshan");
    expect(terms[0]!.count).toBeGreaterThan(0);
  });

  it("keeps Bengali words and conjuncts intact as tokens", () => {
    const bnText = "ঢাকায় সেরা হোটেল বুক করুন। গুলশানে পরিবার নিয়ে থাকার সেরা হোটেল ঢাকা।";
    const tokens = tokenize(bnText);
    expect(tokens).toContain("ঢাকায়");
    expect(tokens).toContain("হোটেল");
    expect(topTerms(bnText, 5).map((t) => t.term)).toContain("হোটেল");
  });

  it("scores prompt coverage deterministically from page evidence", () => {
    const covered = scorePromptCoverage("best boutique hotel in Dhaka with rooftop breakfast", hotelPage);
    expect(covered.termCoverage).toBeGreaterThanOrEqual(0.7);
    expect(covered.headingMatches.length).toBeGreaterThan(0);
    expect(covered.hasFaqSchema).toBe(true);
    expect(covered.score).toBeGreaterThan(60);
    expect(covered.domainCited).toBe(false);

    const withDomain = scorePromptCoverage("best boutique hotel in Dhaka", hotelPage, {
      pageUrl: "https://example.com/stays",
      domain: "example.com",
      brandName: "Gulshan Heights",
    });
    expect(withDomain.domainCited).toBe(true);
    expect(withDomain.brandMentioned).toBe(true);
  });

  it("names missing terms and recommends fixes instead of inventing data", () => {
    const thin: PageFieldsForAnalysis = {
      ...hotelPage,
      headings: [{ level: 1, text: "Welcome" }],
      jsonLd: [],
      plainText: "Welcome to our hotel.",
      wordCount: 4,
    };
    const result = scorePromptCoverage("airport transfer spa pool gym", thin);
    expect(result.termCoverage).toBe(0);
    expect(result.missingTerms).toEqual(expect.arrayContaining(["airport", "transfer", "spa", "pool", "gym"]));
    expect(result.recommendations.join(" ")).toMatch(/missing terms/i);
    expect(result.recommendations.join(" ")).toMatch(/thin/i);
  });

  it("builds deterministic prompt suggestions from topic and entities", () => {
    const suggestions = buildPromptSuggestions("boutique hotel Dhaka", ["Gulshan", "family rooms"]);
    expect(suggestions.length).toBeGreaterThanOrEqual(5);
    expect(suggestions.join(" ")).toContain("boutique hotel Dhaka");
    expect(suggestions.join(" ")).toContain("Gulshan");
    expect(buildPromptSuggestions("   ")).toEqual([]);
    expect(withTopTerms(analyzeOnPage(hotelPage, hotelHtml), hotelPage.plainText).topTerms.length).toBeGreaterThan(0);
  });
});
