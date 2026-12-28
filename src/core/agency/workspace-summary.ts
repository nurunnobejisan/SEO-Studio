export interface ClientWorkspaceRecord {
  id: string;
  name: string;
  domain: string;
  seoScore: number | null;
  pendingApprovals: number;
  activeAlerts: number;
}

export interface AgencyOverview {
  totalWorkspaces: number;
  averageSeoScore: number | null;
  totalPendingApprovals: number;
  totalActiveAlerts: number;
  provenance: "measured" | "unavailable";
}

export function buildAgencyOverview(workspaces: ClientWorkspaceRecord[]): AgencyOverview {
  if (workspaces.length === 0) {
    return {
      totalWorkspaces: 0,
      averageSeoScore: null,
      totalPendingApprovals: 0,
      totalActiveAlerts: 0,
      provenance: "unavailable",
    };
  }

  const scored = workspaces.filter((w) => typeof w.seoScore === "number");
  const averageSeoScore =
    scored.length > 0
      ? Math.round(scored.reduce((sum, w) => sum + (w.seoScore ?? 0), 0) / scored.length)
      : null;

  return {
    totalWorkspaces: workspaces.length,
    averageSeoScore,
    totalPendingApprovals: workspaces.reduce((sum, w) => sum + w.pendingApprovals, 0),
    totalActiveAlerts: workspaces.reduce((sum, w) => sum + w.activeAlerts, 0),
    provenance: scored.length > 0 ? "measured" : "unavailable",
  };
}
