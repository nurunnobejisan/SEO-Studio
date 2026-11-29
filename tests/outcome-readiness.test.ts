import { describe, expect, it } from "vitest";
import { measureChange, type MeasureDeps } from "../src/core/outcomes/measure";
import {
  classifyOutcomeReadiness,
  impactProvenance,
  withholdingReason,
} from "../src/core/outcomes/readiness";
import type { ChangeEvent, OutcomeRecord } from "../src/core/outcomes/types";
import type { GscSearchRow } from "../src/core/gsc/types";

const CHANGE: ChangeEvent = {
  id: "chg_1",
  siteUrl: "sc-domain:example.com",
  pageUrl: "https://example.com/rooms",
  kind: "metadata_generation",
  summary: "test",
  appliedAt: "2026-01-01T00:00:00Z",
  provenance: "measured",
};

function outcome(overrides: Partial<OutcomeRecord> = {}): OutcomeRecord {
  return {
    id: "out_1",
    changeId: "chg_1",
    siteUrl: "sc-domain:example.com",
    pageUrl: "https://example.com/rooms",
    measuredAt: "2026-01-30T00:00:00Z",
    provenance: "measured",
    windowDays: 28,
    afterComplete: true,
    beforeWindow: { startDate: "2025-12-04", endDate: "2025-12-31" },
    afterWindow: { startDate: "2026-01-04", endDate: "2026-01-31" },
    changed: {
      before: { page: CHANGE.pageUrl, clicks: 10, impressions: 100, ctr: 0.1, position: 8 },
      after: { page: CHANGE.pageUrl, clicks: 12, impressions: 100, ctr: 0.12, position: 7 },
      delta: { clicks: 2, impressions: 0, ctr: 0.02, position: -1 },
    },
    control: {
      pages: ["https://example.com/other"],
      before: { clicks: 10, impressions: 100, ctr: 0.1, position: 8 },
      after: { clicks: 10, impressions: 100, ctr: 0.1, position: 8 },
      delta: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
    },
    ...overrides,
  };
}

describe("outcome readiness", () => {
  it("withholds unavailable, filling and incomplete rows", () => {
    expect(classifyOutcomeReadiness(null)).toBe("unavailable");
    expect(classifyOutcomeReadiness(outcome({ provenance: "unavailable" }))).toBe("unavailable");
    expect(classifyOutcomeReadiness(outcome({ afterComplete: false }))).toBe("after_window_filling");
    // Legacy rows can say `measured` while the reason says the window is filling.
    expect(
      classifyOutcomeReadiness(outcome({ reason: "After window still filling (Search Console data lag)" })),
    ).toBe("after_window_filling");
    expect(classifyOutcomeReadiness(outcome({ changed: { ...outcome().changed, delta: null } }))).toBe("incomplete");
    expect(classifyOutcomeReadiness(outcome())).toBe("reportable");
  });

  it("never labels a withheld effect as estimated or measured", () => {
    expect(impactProvenance(outcome())).toBe("estimated");
    expect(impactProvenance(outcome({ afterComplete: false }))).toBe("unavailable");
    expect(impactProvenance(outcome({ provenance: "unavailable" }))).toBe("unavailable");
    expect(withholdingReason(outcome())).toBeNull();
    expect(withholdingReason(outcome({ afterComplete: false }))).toMatch(/no impact reported/i);
    expect(withholdingReason(outcome({ provenance: "unavailable" }))).toMatch(/unavailable/i);
  });

  it("labels a still-filling measurement unavailable at the source", async () => {
    const row = (page: string, clicks: number): GscSearchRow => ({
      keys: [page],
      clicks,
      impressions: 100,
      ctr: clicks / 100,
      position: 5,
    });
    const deps: MeasureDeps = {
      isConfigured: () => true,
      fetchPages: async () => [row(CHANGE.pageUrl, 12), row("https://example.com/other", 8)],
      now: () => new Date("2026-01-10T00:00:00Z"),
    };
    const record = await measureChange(CHANGE, deps);
    expect(record.afterComplete).toBe(false);
    expect(record.provenance).toBe("unavailable");
    expect(record.reason).toMatch(/still filling/i);
    expect(record.changed.delta).toBeNull();
    expect(record.control).toBeNull();
    expect(impactProvenance(record)).toBe("unavailable");
  });
});
