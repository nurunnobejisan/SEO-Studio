import { describe, expect, it } from "vitest";
import { analyzeTextContent, stripHtmlToText, tokenizeWords } from "@/core/tools/text-counter";

describe("B2 — Text / Keyword Counter core logic", () => {
  it("counts words, sentences, paragraphs, reading time (238 wpm), and n-grams in English", () => {
    const text = [
      "Welcome to Grand Hotel Portland. Our downtown suites offer quiet comfort.",
      "Book direct at Grand Hotel Portland for flexible rates and walkable dining.",
    ].join("\n\n");

    const res = analyzeTextContent(text, {
      filterStopwords: true,
      targetKeyword: "Grand Hotel Portland",
    });

    expect(res.words).toBe(23);
    expect(res.sentences).toBe(3);
    expect(res.paragraphs).toBe(2);
    expect(res.avgSentenceLength).toBe(7.7);
    expect(res.readingTimeMinutes).toBeCloseTo(23 / 238, 2);
    expect(res.longestSentences[0]?.wordCount).toBeGreaterThanOrEqual(8);

    expect(res.targetKeywordAnalysis).toEqual({
      query: "Grand Hotel Portland",
      count: 2,
      densityPct: Number(((2 / 23) * 100).toFixed(2)),
      firstOccurrenceWord: 3,
      inFirst100Words: true,
      stuffingWarning: true,
    });

    expect(res.trigrams.some((g) => g.phrase === "grand hotel portland" && g.count === 2)).toBe(
      true
    );
    expect(res.unigrams.some((g) => g.phrase === "the" || g.phrase === "to")).toBe(false);
  });

  it("tokenizes Bengali text accurately without splitting vowel marks", () => {
    const bengali = "আমি বাংলায় গান গাই। কক্সবাজারের হোটেল এবং রিসোর্ট বুকিং।";
    const res = analyzeTextContent(bengali, { targetKeyword: "হোটেল" });

    expect(res.words).toBe(9);
    expect(res.sentences).toBe(2);
    expect(res.paragraphs).toBe(1);
    expect(res.targetKeywordAnalysis?.count).toBe(1);
    expect(res.targetKeywordAnalysis?.firstOccurrenceWord).toBe(6);
    expect(res.unigrams.some((u) => u.phrase === "কক্সবাজারের")).toBe(true);
  });

  it("tokenizes mixed English + Bengali string accurately", () => {
    const mixed = "Hotel Dhaka (ঢাকা) offers 24/7 Wi-Fi এবং সেরা সেবা!";
    const res = analyzeTextContent(mixed, { targetKeyword: "ঢাকা" });

    expect(res.words).toBe(11);
    expect(res.targetKeywordAnalysis?.count).toBe(1);
    expect(res.targetKeywordAnalysis?.firstOccurrenceWord).toBe(3);
    expect(res.unigrams.some((u) => u.phrase === "ঢাকা")).toBe(true);
    expect(res.unigrams.some((u) => u.phrase === "সেবা")).toBe(true);
  });

  it("falls back cleanly to Unicode \\p{L}\\p{N}\\p{M} regex when Intl.Segmenter is unavailable", () => {
    const originalSegmenter = Intl.Segmenter;
    try {
      Object.defineProperty(Intl, "Segmenter", {
        value: undefined,
        configurable: true,
      });
      const tokens = tokenizeWords("Hotel Dhaka ঢাকা এবং সেবা!");
      expect(tokens).toEqual(["Hotel", "Dhaka", "ঢাকা", "এবং", "সেবা"]);
    } finally {
      Object.defineProperty(Intl, "Segmenter", {
        value: originalSegmenter,
        configurable: true,
      });
    }
  });

  it("strips scripts, styles, and tags when HTML mode is enabled", () => {
    const html = `
      <html>
        <head>
          <style>body { color: red; }</style>
          <script>const hiddenVar = "ignored";</script>
        </head>
        <body>
          <h1>Boutique &amp; Luxury Suites</h1>
          <p>First paragraph here.</p>
          <p>Second paragraph here.</p>
        </body>
      </html>
    `;
    const clean = stripHtmlToText(html);
    expect(clean).not.toContain("hiddenVar");
    expect(clean).not.toContain("color: red");
    expect(clean).toContain("Boutique & Luxury Suites");

    const res = analyzeTextContent(html, { isHtml: true });
    expect(res.paragraphs).toBe(3);
    expect(res.words).toBe(9);
  });

  it("flags keyword density > 3% as stuffing warning", () => {
    const lowDensity = analyzeTextContent(
      `${"hotel ".repeat(1)}${"welcome guest comfort room ".repeat(25)}`,
      { targetKeyword: "hotel" }
    );
    expect(lowDensity.targetKeywordAnalysis?.stuffingWarning).toBe(false);

    const highDensity = analyzeTextContent("hotel ".repeat(5) + "room suite stay ".repeat(10), {
      targetKeyword: "hotel",
    });
    expect(highDensity.targetKeywordAnalysis?.stuffingWarning).toBe(true);
  });
});
