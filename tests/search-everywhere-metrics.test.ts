import { describe, expect, it } from "vitest";
import { computeSearchEverywhereMetrics } from "@/core/intelligence/search-everywhere-store";

describe("computeSearchEverywhereMetrics", () => {
  it("returns unavailable provenance when no observations exist", () => {
    const result = computeSearchEverywhereMetrics("example.com", 10, []);
    expect(result.provenance).toBe("unavailable");
    expect(result.brandMentionRate).toBeNull();
    expect(result.queryCoverage).toBe(0);
  });

  it("computes all 6 Search Everywhere metrics from real observations", () => {
    const result = computeSearchEverywhereMetrics("example.com", 4, [
      {
        queryId: "q1",
        platform: "perplexity",
        brandMentioned: true,
        isFirstMention: true,
        citedDomains: ["example.com", "g2.com"],
        competitorsMentioned: ["compA.com"],
        observedAt: "2026-12-27T10:00:00Z",
      },
      {
        queryId: "q2",
        platform: "chatgpt",
        brandMentioned: false,
        isFirstMention: false,
        citedDomains: ["compA.com", "wikipedia.org"],
        competitorsMentioned: ["compA.com"],
        observedAt: "2026-12-27T10:05:00Z",
      },
    ]);

    expect(result.provenance).toBe("measured");
    expect(result.brandMentionRate).toBe(50);
    expect(result.citationShare).toBe(25);
    expect(result.firstMentionShare).toBe(50);
    expect(result.competitorShare).toEqual({ "compA.com": 100 });
    expect(result.sourceDiversity).toBe(4);
    expect(result.queryCoverage).toBe(50);
  });
});
