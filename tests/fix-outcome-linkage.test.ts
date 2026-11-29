import { describe, expect, it } from "vitest";
import {
  assertDeployedFix,
  buildFixOutcomeView,
  FixChainError,
  MIN_MEASURED_CHANGES,
} from "../src/core/outcomes/fix-chain";
import { computeGeoCitabilityDelta, type GeoCitabilityDelta } from "../src/core/outcomes/geo-citability";
import type { ChangeEvent, FixChain, OutcomeRecord } from "../src/core/outcomes/types";
import type { GeoAuditReport } from "../rules/geo/types";

function change(id: string, chain?: FixChain, kind = "metadata_generation"): ChangeEvent {
  return {
    id,
    siteUrl: "sc-domain:example.com",
    pageUrl: `https://example.com/${id}`,
    kind,
    summary: "test fix",
    appliedAt: "2026-01-01T00:00:00Z",
    provenance: "measured",
    ...(chain ? { fixChain: chain } : {}),
  };
}

const MODEL_CHAIN: FixChain = {
  source: "model",
  task: "metadata_generation",
  provider: "custom",
  adapterVersion: "v1",
  modelCallId: "call_1",
  reviewId: "rev_1",
  approvalId: "apr_1",
  deployId: "dep_1",
};

function audit(score: number, capturedAt: string): GeoAuditReport {
  return {
    url: "https://example.com/audit",
    domain: "example.com",
    capturedAt,
    version: "geo-audit/1.0.0",
    citability: {
      id: "citability",
      label: "Citability",
      score,
      provenance: "estimated",
      formula: "documented heuristic",
      version: "citability/1.0.0",
      components: [
        { id: "structured_data", label: "Structured data", weight: 1, score, provenance: "estimated", inputs: {}, notes: [] },
      ],
    },
  } as unknown as GeoAuditReport;
}

function geoDelta(score: number): GeoCitabilityDelta {
  return computeGeoCitabilityDelta(audit(score, "2026-01-01T00:00:00Z"), audit(score + 6, "2026-01-20T00:00:00Z"));
}

function outcome(c: ChangeEvent, complete: boolean, clicks: number, delta?: GeoCitabilityDelta): OutcomeRecord {
  return {
    id: `out_${c.id}`,
    changeId: c.id,
    siteUrl: c.siteUrl,
    pageUrl: c.pageUrl,
    measuredAt: "2026-02-01T00:00:00Z",
    provenance: "measured",
    windowDays: 28,
    afterComplete: complete,
    beforeWindow: { startDate: "2025-12-01", endDate: "2025-12-31" },
    afterWindow: { startDate: "2026-01-04", endDate: "2026-02-01" },
    changed: {
      before: { page: c.pageUrl, clicks: 100, impressions: 1000, ctr: 0.1, position: 10 },
      after: { page: c.pageUrl, clicks, impressions: 1000, ctr: 0.1, position: 9 },
      delta: { clicks: clicks - 100, impressions: 0, ctr: 0, position: -1 },
    },
    control: {
      pages: ["https://example.com/control"],
      before: { clicks: 100, impressions: 1000, ctr: 0.1, position: 10 },
      after: { clicks: 100, impressions: 1000, ctr: 0.1, position: 10 },
      delta: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    },
    ...(delta ? { geoCitabilityDelta: delta } : {}),
  };
}

describe("fix → outcome linkage", () => {
  it("refuses a model fix whose chain is incomplete", () => {
    expect(() => assertDeployedFix({ ...MODEL_CHAIN, deployId: undefined })).toThrow(FixChainError);
    expect(() => assertDeployedFix({ ...MODEL_CHAIN, approvalId: undefined })).toThrow(
      /no OutcomeRecord may be created/,
    );
    expect(() => assertDeployedFix(MODEL_CHAIN)).not.toThrow();
  });

  it("counts only complete measured changes, and needs 20 before reporting an effect", () => {
    const changes = Array.from({ length: MIN_MEASURED_CHANGES }, (_, i) => change(`chg_${i}`, MODEL_CHAIN));
    const outcomes = changes.map((c) => outcome(c, true, 115));
    const short = buildFixOutcomeView(changes.slice(0, -1), outcomes);
    expect(short.rows[0]!.status).toBe("insufficient_data");
    expect(short.rows[0]!.effect).toBeNull();
    const full = buildFixOutcomeView(changes, outcomes);
    expect(full.rows[0]!.status).toBe("measured");
    expect(full.rows[0]!.effect?.medianNetClicks).toBe(15);
  });

  it("never counts a still-filling after-window", () => {
    const changes = Array.from({ length: MIN_MEASURED_CHANGES }, (_, i) => change(`fill_${i}`, MODEL_CHAIN));
    const outcomes = changes.map((c) => outcome(c, false, 900));
    const view = buildFixOutcomeView(changes, outcomes);
    expect(view.rows[0]!.status).toBe("after_window_filling");
    expect(view.rows[0]!.sampleSize).toBe(0);
    expect(view.rows[0]!.effect).toBeNull();
  });

  it("keeps an unavailable filling row out of the sample without mislabelling it", () => {
    const changes = Array.from({ length: MIN_MEASURED_CHANGES }, (_, i) => change(`unavail_${i}`, MODEL_CHAIN));
    const outcomes = changes.map((c) => ({
      ...outcome(c, false, 900),
      provenance: "unavailable" as const,
      reason: "After window still filling (Search Console data lag)",
    }));
    const view = buildFixOutcomeView(changes, outcomes);
    expect(view.rows[0]!.status).toBe("after_window_filling");
    expect(view.rows[0]!.sampleSize).toBe(0);
    expect(view.rows[0]!.effect).toBeNull();
    expect(view.notes.join(" ")).toContain("unavailable");
  });

  it("attributes adapter and free-chain fixes separately", () => {
    const adapter = change("adapter", MODEL_CHAIN);
    const free = change("free", { ...MODEL_CHAIN, adapterVersion: null, provider: "frontier" });
    const view = buildFixOutcomeView([adapter, free], [outcome(adapter, true, 120), outcome(free, true, 80)]);
    expect(view.rows).toHaveLength(2);
    expect(view.rows.map((row) => row.adapterVersion)).toEqual(["v1", null]);
  });

  it("an outcome for a fix with no deploy is never attributed", () => {
    const undeployed = change("undeployed", { ...MODEL_CHAIN, deployId: undefined });
    const view = buildFixOutcomeView([undeployed], [outcome(undeployed, true, 999)]);
    expect(view.rows[0]!.status).toBe("not_deployed");
    expect(view.rows[0]!.sampleSize).toBe(0);
    expect(view.rows[0]!.effect).toBeNull();
  });

  it("shows the audit delta only once the outcome sample is reportable", () => {
    const changes = Array.from({ length: MIN_MEASURED_CHANGES }, (_, i) => change(`geo_${i}`, MODEL_CHAIN));
    const outcomes = changes.map((c) => outcome(c, true, 115, geoDelta(40)));
    const short = buildFixOutcomeView(changes.slice(0, -1), outcomes);
    expect(short.rows[0]!.geoCitabilityDelta).toBeNull();
    const full = buildFixOutcomeView(changes, outcomes);
    expect(full.rows[0]!.geoCitabilityDelta).toMatchObject({
      sampleSize: MIN_MEASURED_CHANGES,
      medianScoreDelta: 6,
      magnitudeBands: { small: 0, medium: MIN_MEASURED_CHANGES, large: 0 },
    });
    expect(full.notes.join(" ")).toContain("not a measurement of AI citations");
  });
});
