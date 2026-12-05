import type { ReferringDomainRow, ReferringDomainsSummary } from "@/tasks/semrush-referring-domains/types";

export interface ReferringDomainsRunLike {
  propertyName: string;
  filename: string;
  summary: ReferringDomainsSummary;
  rows: ReferringDomainRow[];
  generatedAt: string;
}

export interface ReferringDomainsReportSection {
  title: string;
  available: boolean;
  note: string;
  totalKept: number | null;
  avgAscore: number | null;
  ascore30Plus: number | null;
  removedInvalid: number | null;
  bands: { label: string; count: number | null }[];
  topDomains: Array<{
    domain: string;
    ascore: number;
    backlinks: number;
    firstSeen: string;
    lastSeen: string;
  }>;
  sourceDate: string | null;
  validityChecked: boolean | null;
}

const TAG = "[referring-domains]";

export function buildReferringDomainsSection(
  runOutput: ReferringDomainsRunLike | null | undefined,
): ReferringDomainsReportSection {
  if (!runOutput) {
    return {
      title: "Referring domains data not provided",
      available: false,
      note: `Data not provided. ${TAG}`,
      totalKept: null,
      avgAscore: null,
      ascore30Plus: null,
      removedInvalid: null,
      bands: [
        { label: "6-9", count: null },
        { label: "10-29", count: null },
        { label: "30-49", count: null },
        { label: "50+", count: null },
      ],
      topDomains: [],
      sourceDate: null,
      validityChecked: null,
    };
  }

  const rows = runOutput.rows ?? [];
  const total = rows.length;
  const ascore30Plus = rows.filter((r) => r["Domain ascore"] >= 30).length;
  const ascore40Plus = rows.filter((r) => r["Domain ascore"] >= 40).length;
  const avg = total > 0 ? Math.round((rows.reduce((sum, r) => sum + r["Domain ascore"], 0) / total) * 10) / 10 : 0;
  const removedInvalid = runOutput.summary?.removedInvalid ?? 0;
  const bands = [
    { label: "6-9", count: runOutput.summary?.bands?.["6-9"] ?? rows.filter((r) => r["Domain ascore"] >= 6 && r["Domain ascore"] <= 9).length },
    { label: "10-29", count: runOutput.summary?.bands?.["10-29"] ?? rows.filter((r) => r["Domain ascore"] >= 10 && r["Domain ascore"] <= 29).length },
    { label: "30-49", count: runOutput.summary?.bands?.["30-49"] ?? rows.filter((r) => r["Domain ascore"] >= 30 && r["Domain ascore"] <= 49).length },
    { label: "50+", count: runOutput.summary?.bands?.["50+"] ?? rows.filter((r) => r["Domain ascore"] >= 50).length },
  ];

  const topDomains = [...rows]
    .sort((a, b) => b["Domain ascore"] - a["Domain ascore"] || a["First seen"].localeCompare(b["First seen"]))
    .slice(0, 10)
    .map((r) => ({
      domain: r.Domain,
      ascore: r["Domain ascore"],
      backlinks: r.Backlinks,
      firstSeen: r["First seen"],
      lastSeen: r["Last seen"],
    }));

  const title = `${total} quality referring domain${total === 1 ? "" : "s"}, ${ascore40Plus} above ascore 40`;

  return {
    title,
    available: true,
    note: `Source: Semrush Referring Domains export, ${runOutput.generatedAt.slice(0, 10)}. ${TAG}`,
    totalKept: total,
    avgAscore: avg,
    ascore30Plus,
    removedInvalid,
    bands,
    topDomains,
    sourceDate: runOutput.generatedAt.slice(0, 10),
    validityChecked: runOutput.summary?.validityChecked ?? null,
  };
}

export function renderReferringDomainsSectionMarkdown(section: ReferringDomainsReportSection): string {
  if (!section.available) {
    return `## Referring domains & backlink summary\n\nData not provided. ${TAG}\n`;
  }
  const lines: string[] = [];
  lines.push(`## ${section.title} ${TAG}`);
  lines.push("");
  lines.push(`- Referring domains: ${section.totalKept} ${TAG}`);
  lines.push(`- Avg. ascore: ${section.avgAscore} ${TAG}`);
  lines.push(`- Domains with ascore 30+: ${section.ascore30Plus} ${TAG}`);
  lines.push(`- Removed as invalid: ${section.removedInvalid} ${TAG}`);
  lines.push("");
  lines.push(`### Domains by ascore band ${TAG}`);
  for (const band of section.bands) lines.push(`- ${band.label}: ${band.count} ${TAG}`);
  lines.push("");
  lines.push(`### Top 10 domains by ascore ${TAG}`);
  lines.push("| Domain | Ascore | Backlinks | First seen | Last seen |");
  lines.push("|---|---:|---:|---|---|");
  for (const row of section.topDomains) {
    lines.push(`| ${row.domain} | ${row.ascore} | ${row.backlinks} | ${row.firstSeen} | ${row.lastSeen} |`);
  }
  lines.push("");
  lines.push(section.note);
  return lines.join("\n");
}
