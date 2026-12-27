export interface SearchObservation {
  queryId: string;
  platform: string;
  brandMentioned: boolean;
  isFirstMention: boolean;
  citedDomains: string[];
  competitorsMentioned: string[];
  observedAt: string;
}

export interface SearchEverywhereMetrics {
  brandMentionRate: number | null;
  citationShare: number | null;
  firstMentionShare: number | null;
  competitorShare: Record<string, number>;
  sourceDiversity: number;
  queryCoverage: number | null;
  provenance: "measured" | "unavailable";
}

export function computeSearchEverywhereMetrics(
  brandDomain: string,
  totalTrackedQueries: number,
  observations: SearchObservation[]
): SearchEverywhereMetrics {
  if (observations.length === 0) {
    return {
      brandMentionRate: null,
      citationShare: null,
      firstMentionShare: null,
      competitorShare: {},
      sourceDiversity: 0,
      queryCoverage: totalTrackedQueries > 0 ? 0 : null,
      provenance: "unavailable",
    };
  }

  const total = observations.length;
  const mentionedCount = observations.filter((o) => o.brandMentioned).length;
  const firstMentionCount = observations.filter((o) => o.isFirstMention).length;

  const allCitations = observations.flatMap((o) => o.citedDomains);
  const brandCitations = allCitations.filter((d) =>
    d.toLowerCase().includes(brandDomain.toLowerCase())
  ).length;
  const distinctDomains = new Set(allCitations.map((d) => d.toLowerCase()));

  const competitorCounts: Record<string, number> = {};
  for (const obs of observations) {
    for (const comp of obs.competitorsMentioned) {
      competitorCounts[comp] = (competitorCounts[comp] ?? 0) + 1;
    }
  }
  const competitorShare: Record<string, number> = {};
  for (const [comp, count] of Object.entries(competitorCounts)) {
    competitorShare[comp] = Math.round((count / total) * 100);
  }

  const coveredQueries = new Set(observations.map((o) => o.queryId)).size;

  return {
    brandMentionRate: Math.round((mentionedCount / total) * 100),
    citationShare: allCitations.length > 0 ? Math.round((brandCitations / allCitations.length) * 100) : 0,
    firstMentionShare: Math.round((firstMentionCount / total) * 100),
    competitorShare,
    sourceDiversity: distinctDomains.size,
    queryCoverage: totalTrackedQueries > 0 ? Math.round((coveredQueries / totalTrackedQueries) * 100) : null,
    provenance: "measured",
  };
}
