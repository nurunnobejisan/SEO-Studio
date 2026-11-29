import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HOTEL_SCHEMA_RULES } from "@/packs/hotel/schema-rules";
import { TEMPLATES_DATA } from "@/packs/hotel/templates";

describe("W0.1 — Hotel schema rules & copy grounding", () => {
  it("documents accurate Google Search Central eligibility without false carousel or FAQ claims", () => {
    const hotelRule = HOTEL_SCHEMA_RULES.find((r) => r.jsonLdType === "Hotel");
    expect(hotelRule).toBeDefined();
    expect(hotelRule?.rationale).not.toMatch(/drops the listing from hotel carousels/i);
    expect(hotelRule?.rationale).toMatch(/entity understanding|no standalone/i);

    const faqRule = HOTEL_SCHEMA_RULES.find((r) => r.jsonLdType === "FAQPage");
    expect(faqRule).toBeDefined();
    expect(faqRule?.rationale).toMatch(/no longer grants general FAQ/i);

    const ratingRule = HOTEL_SCHEMA_RULES.find((r) => r.jsonLdType === "AggregateRating");
    expect(ratingRule).toBeDefined();
    expect(ratingRule?.rationale).toMatch(/self-serving/i);
  });

  it("cites Google Search Central documentation URLs in schema-rules.ts comments", () => {
    const src = readFileSync(resolve(process.cwd(), "src/packs/hotel/schema-rules.ts"), "utf8");
    expect(src).toContain("https://developers.google.com/search/docs/appearance/structured-data/local-business");
    expect(src).toContain("https://developers.google.com/search/docs/appearance/structured-data/faqpage");
    expect(src).toContain("https://developers.google.com/search/docs/appearance/structured-data/review-snippet");
  });

  it("removes deprecated HowTo template types and unqualified 100% guarantees", () => {
    for (const tpl of TEMPLATES_DATA) {
      expect(tpl.schemaType as string).not.toBe("HowTo");
      expect(tpl.directAnswer).not.toContain("100% green assessment");
      expect(tpl.directAnswer).not.toContain("100% data cleanliness");
    }

    const llmsFull = readFileSync(resolve(process.cwd(), "public/llms-full.txt"), "utf8");
    expect(llmsFull).not.toContain("Schema: HowTo");
    expect(llmsFull).not.toContain("100% green assessment");
  });
});
