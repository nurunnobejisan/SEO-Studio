/**
 * Compact, provenance-tagged view of the optional deterministic GEO audit.
 *
 * All four export formats render these same rows, so an exported `geoAudit`
 * section cannot disagree with itself between HTML, PDF, CSV and PPTX.
 */

import type { FullWebsiteAuditReport } from "../full-audit/types.ts";

export interface GeoAuditSummaryRow {
  label: string;
  value: string;
  provenance: "measured" | "estimated" | "unavailable";
}

export function buildGeoAuditSummary(report: FullWebsiteAuditReport): GeoAuditSummaryRow[] {
  const geo = report.geoAudit;
  if (!geo) return [];

  const score = geo.llmsTxt.score === null ? "unavailable" : String(geo.llmsTxt.score);
  return [
    { label: "GEO audit version", value: geo.version, provenance: "measured" },
    {
      label: "llms.txt",
      value: `${geo.llmsTxt.status} (score ${score})`,
      provenance: geo.llmsTxt.provenance,
    },
    {
      label: "AI crawlers blocked",
      value: geo.aiCrawlers.blockedBots.length > 0 ? geo.aiCrawlers.blockedBots.join(", ") : "none",
      provenance: geo.aiCrawlers.provenance,
    },
    {
      label: "Citability",
      value: `${geo.citability.score}/100 - ${geo.citability.formula}`,
      provenance: geo.citability.provenance,
    },
    {
      label: "Drift",
      value:
        geo.drift.scoreDelta === null
          ? geo.drift.status
          : `${geo.drift.status} (${geo.drift.scoreDelta})`,
      provenance: geo.drift.provenance,
    },
    { label: "Issues", value: String(geo.issues.length), provenance: "measured" },
  ];
}
