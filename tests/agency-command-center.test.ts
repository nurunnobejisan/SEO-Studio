import { describe, expect, it } from "vitest";
import { buildAgencyOverview } from "@/core/agency/workspace-summary";

describe("buildAgencyOverview", () => {
  it("returns unavailable when no workspaces exist", () => {
    const res = buildAgencyOverview([]);
    expect(res.provenance).toBe("unavailable");
    expect(res.averageSeoScore).toBeNull();
  });

  it("aggregates measured scores, pending approvals, and alerts", () => {
    const res = buildAgencyOverview([
      { id: "1", name: "Alpha", domain: "alpha.com", seoScore: 80, pendingApprovals: 2, activeAlerts: 1 },
      { id: "2", name: "Beta", domain: "beta.com", seoScore: 90, pendingApprovals: 1, activeAlerts: 0 },
    ]);
    expect(res.provenance).toBe("measured");
    expect(res.totalWorkspaces).toBe(2);
    expect(res.averageSeoScore).toBe(85);
    expect(res.totalPendingApprovals).toBe(3);
    expect(res.totalActiveAlerts).toBe(1);
  });
});
