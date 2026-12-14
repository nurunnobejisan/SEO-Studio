import type { AuditDiffRecord } from "../services/crawl-store";
import type { CrawlGraphAnalysis } from "../services/site-crawler";
import type { LlmsTxtAuditResult } from "../services/llms-txt";

export interface V4DeliverableBundle {
  domain: string;
  healthScore: number;
  pagesCrawled: number;
  graph: CrawlGraphAnalysis;
  diff: AuditDiffRecord | null;
  geo: LlmsTxtAuditResult | null;
  bilingualCollisions: Array<{ bn: string; bnLatn: string; canonicalBn: string }>;
}

export function renderV4SummaryMarkdown(bundle: V4DeliverableBundle): string {
  const lines: string[] = [
    `# SEO-Studio v4.0 Agency Deliverable — ${bundle.domain}`,
    "",
    `- **Site Health Score:** ${bundle.healthScore}/100`,
    `- **Pages Crawled:** ${bundle.pagesCrawled}`,
    `- **Orphan Pages:** ${bundle.graph.orphanPages.length}`,
    `- **Canonical Loops/Chains:** ${bundle.graph.canonicalIssues.length}`,
    `- **Hreflang Reciprocity Errors:** ${bundle.graph.hreflangErrors.length}`,
  ];

  if (bundle.diff) {
    lines.push(
      `- **Score Delta vs Previous Run:** ${bundle.diff.scoreDelta >= 0 ? "+" : ""}${bundle.diff.scoreDelta}`,
      `- **New Regressions:** ${bundle.diff.newIssuesCount} | **Resolved:** ${bundle.diff.resolvedIssuesCount}`
    );
  }

  if (bundle.geo) {
    lines.push(
      "",
      "## GEO & AI Citation Readiness",
      `- \`/llms.txt\`: ${bundle.geo.llmsTxtPresent ? "Present" : "Missing"} (${bundle.geo.provenance})`,
      `- \`/llms-full.txt\`: ${bundle.geo.llmsFullTxtPresent ? "Present" : "Missing"}`
    );
  }

  if (bundle.bilingualCollisions.length > 0) {
    lines.push("", "## South Asian Bilingual Cannibalization");
    for (const c of bundle.bilingualCollisions) {
      lines.push(`- \`${c.bnLatn}\` ↔ \`${c.bn}\``);
    }
  }

  return lines.join("\n");
}

export function renderV4SummaryCsv(bundle: V4DeliverableBundle): string {
  const rows = [
    ["Metric", "Value", "Provenance"],
    ["Domain", bundle.domain, "measured"],
    ["Health Score", String(bundle.healthScore), "measured"],
    ["Pages Crawled", String(bundle.pagesCrawled), "measured"],
    ["Orphan Pages", String(bundle.graph.orphanPages.length), "measured"],
    ["Canonical Issues", String(bundle.graph.canonicalIssues.length), "measured"],
    ["Hreflang Errors", String(bundle.graph.hreflangErrors.length), "measured"],
    ["llms.txt Present", bundle.geo ? String(bundle.geo.llmsTxtPresent) : "unavailable", bundle.geo?.provenance ?? "unavailable"],
  ];
  return rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
}
