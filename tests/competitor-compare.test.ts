import { describe, expect, it } from "vitest";
import { compareCompetitors, type DomainSnapshot } from "@/core/intelligence/competitor-compare";

describe("compareCompetitors", () => {
  it("computes deltas and preserves dataSource and collectedAt", () => {
    const primary: DomainSnapshot = {
      domain: "brand.com",
      technicalScore: 90,
      aiVisibilityScore: 75,
      hasSchema: true,
      llmsTxtFound: true,
      dataSource: "seo-studio-crawl",
      collectedAt: "2026-12-27T10:00:00Z",
    };

    const competitors: DomainSnapshot[] = [
      {
        domain: "comp1.com",
        technicalScore: 80,
        aiVisibilityScore: 60,
        hasSchema: true,
        llmsTxtFound: false,
        dataSource: "seo-studio-crawl",
        collectedAt: "2026-12-27T10:05:00Z",
      },
      {
        domain: "comp2.com",
        technicalScore: null,
        aiVisibilityScore: null,
        hasSchema: null,
        llmsTxtFound: null,
        dataSource: "none",
        collectedAt: "2026-12-27T10:05:00Z",
      },
    ];

    const rows = compareCompetitors(primary, competitors);
    expect(rows[0].technicalDelta).toBe(10);
    expect(rows[0].aiDelta).toBe(15);
    expect(rows[0].provenance).toBe("measured");
    expect(rows[0].dataSource).toBe("seo-studio-crawl");
    expect(rows[1].provenance).toBe("unavailable");
  });
});
