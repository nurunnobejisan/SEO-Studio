import { describe, expect, it } from "vitest";
import {
  discoverIntent,
  discoverKeywords,
  extractPageFields,
  scoreDiscoveryPages,
  type DiscoveryPage,
} from "@/lib/keywords/discovery";
import { PROVENANCE_LABELS, type KeywordRow } from "@/lib/keywords/schemas";

const home: DiscoveryPage = {
  url: "https://example.com/",
  title: "Oceanfront Hotel Panama City Beach",
  headings: ["Beachfront Suites & Rooftop Bar"],
  anchors: ["dog friendly hotel near the beach", "book oceanfront hotel rooms"],
  jsonLdNames: ["Sunset Resort"],
  amenityFeatures: ["Pool", "Rooftop Bar"],
  locationEntities: ["Panama City Beach", "Florida"],
  bodyText: "A quiet lounge with shaded seating overlooks the water. Our suites include kitchenettes.",
};

const amenities: DiscoveryPage = {
  url: "https://example.com/amenities",
  title: "Hotel Amenities: Pool and Rooftop Bar",
  headings: ["Heated Pool", "Pet Friendly Rooms"],
  anchors: ["oceanfront hotel pool", "dog friendly hotel"],
  jsonLdNames: [],
  amenityFeatures: ["Pool"],
  locationEntities: ["Panama City Beach"],
  bodyText: "Enjoy the pool and the rooftop bar after a day on the beach.",
};

describe("deterministic keyword discovery", () => {
  it("extracts title, headings, anchors, and JSON-LD fields from HTML", () => {
    const page = extractPageFields(
      "https://example.com/",
      `<html><head><title>Beachfront Hotel &amp; Suites</title>
       <script type="application/ld+json">{"@type":"Hotel","name":"Sunset Resort","amenityFeature":[{"name":"Rooftop Bar"}],"addressLocality":"Panama City Beach"}</script>
       </head><body><h1>Oceanfront Rooms</h1><h2>Best Pool</h2><a href="/rooms">book hotel rooms</a><p>Body copy.</p></body></html>`,
    );
    expect(page.title).toBe("Beachfront Hotel & Suites");
    expect(page.headings).toEqual(["Oceanfront Rooms", "Best Pool"]);
    expect(page.anchors).toContain("book hotel rooms");
    expect(page.jsonLdNames).toContain("Sunset Resort");
    expect(page.amenityFeatures).toContain("Rooftop Bar");
    expect(page.locationEntities).toContain("Panama City Beach");
  });

  it("scores hospitality n-grams from weighted fields without inventing metrics", () => {
    const scored = scoreDiscoveryPages([home, amenities]);
    expect(scored.length).toBeGreaterThan(10);

    for (const candidate of scored) {
      const row = candidate.row;
      expect(row.volume).toBeNull();
      expect(row.kd).toBeNull();
      expect(row.provenance).toBe("discovered");
      expect(row.position).toBeNull();
      expect(PROVENANCE_LABELS[row.provenance]).toBe("discovered");
      expect(row.score).toBeGreaterThan(0);
      expect(row.keyword.length).toBeLessThanOrEqual(80);
      expect(row.bucketName).toBeTruthy();
    }

    const keywords = scored.map((candidate) => candidate.row.keyword);
    expect(keywords).toContain("oceanfront hotel");
    expect(keywords).toContain("beachfront suites");
    expect(keywords).toContain("rooftop bar");
    expect(keywords).toContain("dog friendly hotel");
    expect(keywords.some((keyword) => /shaded seating overlooks/.test(keyword))).toBe(false);
  });

  it("ranks title/heading phrases above incidental body words deterministically", () => {
    const first = scoreDiscoveryPages([home, amenities]);
    const second = scoreDiscoveryPages([home, amenities]);
    expect(first.map((candidate) => [candidate.row.keyword, candidate.score])).toEqual(
      second.map((candidate) => [candidate.row.keyword, candidate.score]),
    );

    const scoreOf = (keyword: string) => first.find((candidate) => candidate.row.keyword === keyword)?.score ?? -1;
    expect(scoreOf("shaded seating")).toBe(-1);
    expect(scoreOf("oceanfront hotel")).toBeGreaterThan(0);
    expect(scoreOf("rooftop bar")).toBeGreaterThan(0);
  });

  it("classifies intent and assigns buckets from the configured bucket engine", () => {
    expect(discoverIntent("book oceanfront hotel rooms")).toBe("booking");
    expect(discoverIntent("hotels near me")).toBe("local");
    expect(discoverIntent("wedding venues")).toBe("event");

    const rows: KeywordRow[] = discoverKeywords([home, amenities]);
    const rooftop = rows.find((row) => row.keyword === "rooftop bar");
    expect(rooftop?.bucketId).toBe("rooftop-bar");
    expect(rooftop?.bucketSource).toBe("keyword");
    expect(rooftop?.sourceFiles).toContain(home.url);
  });

  it("caps pages and candidates and returns nothing for an empty crawl", () => {
    expect(discoverKeywords([], {})).toEqual([]);
    const many = Array.from({ length: 40 }, (_, index) => ({
      ...home,
      url: `https://example.com/page-${index}`,
    }));
    const rows = discoverKeywords(many, { maxPages: 25, limit: 10 });
    expect(rows).toHaveLength(10);
    expect(rows.every((row) => row.volume === null && row.kd === null)).toBe(true);
  });
});
