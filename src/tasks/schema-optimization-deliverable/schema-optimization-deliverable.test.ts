import { describe, expect, it } from "vitest";
import { buildSchemaOptimizationPrompt } from "./prompt";
import { renderSchemaOptimizationDeliverable } from "./render";
import { validateSchemaOptimizationDeliverable } from "./validator";

const validDoc = {
  brandName: "Example Hotel",
  primaryUrl: "https://example.com/",
  crawlSummary: [
    { url: "https://example.com/", status: "crawled" as const, selectedTypes: ["Hotel", "WebSite"], reason: "Homepage brand entity" },
  ],
  definition: {
    intro: "Schema helps search engines understand entities.",
    points: [
      { title: "Rich Snippets / Rich Results & Enhanced Search Appearance", body: "Enables rich results." },
      { title: "Search Engine & AI Understanding (Entities & Context)", body: "Clarifies entities." },
      { title: "Click-Through Rate (CTR) & Qualified Discovery", body: "Improves qualified clicks." },
    ],
  },
  pages: [
    {
      heading: "Home",
      pageLabel: "Home",
      url: "https://example.com/",
      jsonLdScript: `<script type="application/ld+json">\n${JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", "@id": "https://example.com/#website", "url": "https://example.com/", "name": "Example Hotel" },
          { "@type": "Hotel", "@id": "https://example.com/#hotel", "name": "Example Hotel", "url": "https://example.com/" },
        ],
      }, null, 2)}\n</script>`,
    },
  ],
  implementationChecklist: [
    "Place each block in the page <head>.",
    "Validate in Google Rich Results Test.",
    "Validate in Schema.org Validator.",
  ],
  verifyItems: ["[VERIFY FROM LIVE PAGE] Phone number"],
};

describe("schema-optimization-deliverable task", () => {
  it("builds prompt with crawl-first and grounding rules", () => {
    const { system, prompt } = buildSchemaOptimizationPrompt({
      input: {
        property: { name: "Example Hotel", brand: "Example", url: "https://example.com/", city: "Austin", state: "TX", notes: "" },
        targetUrl: "https://example.com/",
      },
    });
    expect(system).toContain("ALWAYS perform live crawling / direct page inspection first");
    expect(system).toContain("Never invent reviews, ratings, or URLs");
    expect(system).toContain("[VERIFY FROM LIVE PAGE]");
    expect(system.toLowerCase()).toContain("never invent urls");
    expect(system).toContain("PER-PAGE SCHEMA OPTIONS MATRIX");
    expect(prompt).toContain("TARGET WEBSITE URL (crawl/inspect first): https://example.com/");
    expect(prompt.toLowerCase()).toContain("do not invent urls");
  });

  it("validates a correct deliverable", () => {
    const result = validateSchemaOptimizationDeliverable(validDoc);
    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("rejects invalid JSON-LD / wrong domain", () => {
    const bad = {
      ...validDoc,
      pages: [{ ...validDoc.pages[0], url: "https://evil.com/", jsonLdScript: "<script type=\"application/ld+json\">{bad}</script>" }],
    };
    const result = validateSchemaOptimizationDeliverable(bad);
    expect(result.success).toBe(false);
    expect(result.errors.some((e) => e.includes("invalid JSON"))).toBe(true);
  });

  it("renders the required structure including crawl summary", () => {
    const md = renderSchemaOptimizationDeliverable(validDoc);
    expect(md).toContain("Example Hotel - Schema Optimization");
    expect(md).toContain("URL: https://example.com/");
    expect(md).toContain("# Crawl Summary & Per-Page Options (Brief)");
    expect(md).toContain("| https://example.com/ | crawled | Hotel, WebSite |");
    expect(md).toContain("# Definition");
    expect(md).toContain("**Definitions**");
    expect(md).toContain("# Home");
    expect(md).toContain("- **Home Page Schema**");
    expect(md).toContain('<script type="application/ld+json">');
    expect(md).toContain("# Implementation & QA Checklist");
  });
});
