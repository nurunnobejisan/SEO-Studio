import { describe, expect, it } from "vitest";
import { computeGeoCitabilityDelta, geoDeltaBand } from "../src/core/outcomes/geo-citability";
import type { GeoAuditReport } from "../rules/geo/types";

function report(
  score: number,
  capturedAt: string,
  options: { version?: string; citabilityVersion?: string; components?: Array<[string, number]> } = {},
): GeoAuditReport {
  const components = (options.components ?? [
    ["structured_data", 40],
    ["answer_coverage", 50],
  ]).map(([id, value]) => ({
    id,
    label: id,
    weight: 0.5,
    score: value,
    provenance: "estimated" as const,
    inputs: {},
    notes: [],
  }));
  return {
    url: "https://example.com/page",
    domain: "example.com",
    capturedAt,
    version: options.version ?? "geo-audit/1.0.0",
    citability: {
      id: "citability",
      label: "Citability",
      score,
      provenance: "estimated",
      formula: "0.5 * structured_data + 0.5 * answer_coverage",
      components,
      version: options.citabilityVersion ?? "citability/1.0.0",
    },
  } as unknown as GeoAuditReport;
}

describe("GEO citability delta", () => {
  it("computes an arithmetic estimated delta with component detail", () => {
    const before = report(40, "2026-01-01T00:00:00Z");
    const after = report(63, "2026-01-20T00:00:00Z", {
      components: [
        ["structured_data", 50],
        ["answer_coverage", 50],
      ],
    });
    const delta = computeGeoCitabilityDelta(before, after);
    expect(delta.provenance).toBe("estimated");
    expect(delta.scoreDelta).toBe(23);
    expect(delta.magnitudeBand).toBe("large");
    expect(delta.componentDeltas.map((component) => component.delta)).toEqual([10, 0]);
    expect(delta.componentDeltas.every((component) => component.provenance === "estimated")).toBe(true);
    expect(delta.note).toContain("not a measurement of citations");
  });

  it("refuses missing, reversed, version-changed and component-changed audits", () => {
    const before = report(40, "2026-01-01T00:00:00Z");
    expect(computeGeoCitabilityDelta(null, before).provenance).toBe("unavailable");
    expect(computeGeoCitabilityDelta(before, null).scoreDelta).toBeNull();
    expect(computeGeoCitabilityDelta(before, report(50, "2025-12-01T00:00:00Z")).provenance).toBe("unavailable");
    expect(
      computeGeoCitabilityDelta(before, report(50, "2026-01-02T00:00:00Z", { version: "geo-audit/2.0.0" }))
        .provenance,
    ).toBe("unavailable");
    expect(
      computeGeoCitabilityDelta(
        before,
        report(50, "2026-01-02T00:00:00Z", { citabilityVersion: "citability/2.0.0" }),
      ).reason,
    ).toMatch(/version changed/);
    expect(
      computeGeoCitabilityDelta(
        before,
        report(50, "2026-01-02T00:00:00Z", { components: [["structured_data", 50]] }),
      ).provenance,
    ).toBe("unavailable");
  });

  it("uses the same magnitude bands as the de-identified ranker", () => {
    expect(geoDeltaBand(0)).toBe("small");
    expect(geoDeltaBand(4.99)).toBe("small");
    expect(geoDeltaBand(5)).toBe("medium");
    expect(geoDeltaBand(19.99)).toBe("medium");
    expect(geoDeltaBand(20)).toBe("large");
    expect(geoDeltaBand(-30)).toBe("large");
  });
});
