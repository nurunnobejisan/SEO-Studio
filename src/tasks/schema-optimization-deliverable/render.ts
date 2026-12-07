import type { SchemaOptimizationDeliverable } from "./schema";

export function renderSchemaOptimizationDeliverable(doc: SchemaOptimizationDeliverable): string {
  const lines: string[] = [];
  lines.push(`${doc.brandName} - Schema Optimization`);
  lines.push(`URL: ${doc.primaryUrl}`);
  lines.push("");
  lines.push("# Crawl Summary & Per-Page Options (Brief)");
  lines.push("");
  lines.push("| URL | Status | Selected Schema Types | Why |");
  lines.push("|---|---|---|---|");
  for (const row of doc.crawlSummary) {
    const safe = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(`| ${safe(row.url)} | ${safe(row.status)} | ${safe(row.selectedTypes.join(", "))} | ${safe(row.reason)} |`);
  }
  lines.push("");
  lines.push("# Definition");
  lines.push("");
  lines.push("**Definitions**");
  lines.push("");
  lines.push(doc.definition.intro);
  lines.push("");
  doc.definition.points.forEach((p, i) => {
    lines.push(`${i + 1}. **${p.title}:** ${p.body}`);
  });
  lines.push("");

  for (const page of doc.pages) {
    lines.push(`# ${page.heading}`);
    lines.push("");
    lines.push(`- **${page.pageLabel} Page Schema**`);
    lines.push("");
    lines.push(`URL: ${page.url}`);
    lines.push("");
    lines.push("-----");
    lines.push("");
    lines.push(page.jsonLdScript.trim());
    lines.push("");
  }

  lines.push("# Implementation & QA Checklist");
  lines.push("");
  for (const item of doc.implementationChecklist) {
    lines.push(`- ${item}`);
  }
  if (doc.verifyItems.length > 0) {
    lines.push("");
    lines.push("## Items to Verify From Live Page");
    lines.push("");
    for (const item of doc.verifyItems) {
      lines.push(`- ${item}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}
