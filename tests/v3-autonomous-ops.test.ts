import { describe, expect, it } from "vitest";
import { computeFleetDiff } from "../src/core/fleet/diff-engine";
import { loadBrandProfiles } from "../src/core/branding/brand-profile";
import type { FleetSnapshot } from "../src/core/fleet/snapshot-store";

const baseSnap: FleetSnapshot = {
  id: "1",
  domain: "example.com",
  crawledAt: "2026-12-15T00:00:00Z",
  httpStatus: 200,
  overallScore: 88,
  geoScore: 85,
  title: "Example",
  canonical: "https://example.com/",
  robotsMeta: "index, follow",
  htmlLang: "en",
  h1Count: 1,
  jsonLdTypes: ["WebSite"],
  llmsTxtPresent: true,
  provenance: "measured",
};

describe("v3.0 diff-engine", () => {
  it("flags critical regressions for noindex, dropped JSON-LD, and canonical drift", () => {
    const curr: FleetSnapshot = {
      ...baseSnap,
      id: "2",
      robotsMeta: "noindex, nofollow",
      jsonLdTypes: [],
      canonical: "https://other.example.com/",
      htmlLang: "bn",
      llmsTxtPresent: false,
      geoScore: 60,
    };
    const diffs = computeFleetDiff(baseSnap, curr);
    expect(diffs.some((d) => d.field === "robotsMeta" && d.severity === "critical")).toBe(true);
    expect(diffs.some((d) => d.field === "jsonLdTypes" && d.severity === "critical")).toBe(true);
    expect(diffs.some((d) => d.field === "canonical" && d.severity === "critical")).toBe(true);
    expect(diffs.some((d) => d.field === "html[lang]" && d.severity === "warning")).toBe(true);
    expect(diffs.some((d) => d.field === "/llms.txt" && d.severity === "warning")).toBe(true);
    expect(diffs.some((d) => d.field === "geoScore" && d.severity === "warning")).toBe(true);
  });

  it("flags improved when JSON-LD and /llms.txt are added", () => {
    const prev: FleetSnapshot = { ...baseSnap, jsonLdTypes: [], llmsTxtPresent: false };
    const diffs = computeFleetDiff(prev, baseSnap);
    expect(diffs.some((d) => d.field === "jsonLdTypes" && d.severity === "improved")).toBe(true);
    expect(diffs.some((d) => d.field === "/llms.txt" && d.severity === "improved")).toBe(true);
  });
});

describe("v3.0 brand-profile", () => {
  it("returns empty array safely in non-browser environment", () => {
    expect(loadBrandProfiles()).toEqual([]);
  });
});
