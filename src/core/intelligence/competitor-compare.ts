export interface DomainSnapshot {
  domain: string;
  technicalScore: number | null;
  aiVisibilityScore: number | null;
  hasSchema: boolean | null;
  llmsTxtFound: boolean | null;
  dataSource: string;
  collectedAt: string;
}

export interface CompetitorComparisonRow {
  domain: string;
  technicalScore: number | null;
  technicalDelta: number | null;
  aiVisibilityScore: number | null;
  aiDelta: number | null;
  hasSchema: boolean | null;
  llmsTxtFound: boolean | null;
  dataSource: string;
  collectedAt: string;
  provenance: "measured" | "unavailable";
}

export function compareCompetitors(
  primary: DomainSnapshot,
  competitors: DomainSnapshot[]
): CompetitorComparisonRow[] {
  return competitors.map((comp) => {
    const technicalDelta =
      typeof primary.technicalScore === "number" && typeof comp.technicalScore === "number"
        ? primary.technicalScore - comp.technicalScore
        : null;

    const aiDelta =
      typeof primary.aiVisibilityScore === "number" && typeof comp.aiVisibilityScore === "number"
        ? primary.aiVisibilityScore - comp.aiVisibilityScore
        : null;

    const hasAnyMetric =
      typeof comp.technicalScore === "number" || typeof comp.aiVisibilityScore === "number";

    return {
      domain: comp.domain,
      technicalScore: comp.technicalScore,
      technicalDelta,
      aiVisibilityScore: comp.aiVisibilityScore,
      aiDelta,
      hasSchema: comp.hasSchema,
      llmsTxtFound: comp.llmsTxtFound,
      dataSource: comp.dataSource,
      collectedAt: comp.collectedAt,
      provenance: hasAnyMetric ? "measured" : "unavailable",
    };
  });
}
