import type { FleetSnapshot } from "./snapshot-store";

export type DiffSeverity = "critical" | "warning" | "improved";

export interface FleetDiffItem {
  domain: string;
  field: string;
  severity: DiffSeverity;
  previous: string;
  current: string;
  provenance: "measured";
}

export function computeFleetDiff(prev: FleetSnapshot, curr: FleetSnapshot): FleetDiffItem[] {
  const items: FleetDiffItem[] = [];

  if (/noindex/i.test(curr.robotsMeta) && !/noindex/i.test(prev.robotsMeta)) {
    items.push({
      domain: curr.domain,
      field: "robotsMeta",
      severity: "critical",
      previous: prev.robotsMeta || "index",
      current: curr.robotsMeta,
      provenance: "measured",
    });
  }

  if (prev.jsonLdTypes.length > 0 && curr.jsonLdTypes.length === 0) {
    items.push({
      domain: curr.domain,
      field: "jsonLdTypes",
      severity: "critical",
      previous: prev.jsonLdTypes.join(", "),
      current: "None",
      provenance: "measured",
    });
  } else if (prev.jsonLdTypes.length === 0 && curr.jsonLdTypes.length > 0) {
    items.push({
      domain: curr.domain,
      field: "jsonLdTypes",
      severity: "improved",
      previous: "None",
      current: curr.jsonLdTypes.join(", "),
      provenance: "measured",
    });
  }

  if (prev.canonical !== curr.canonical && curr.canonical) {
    items.push({
      domain: curr.domain,
      field: "canonical",
      severity: "critical",
      previous: prev.canonical || "(missing)",
      current: curr.canonical,
      provenance: "measured",
    });
  }

  if (prev.htmlLang !== curr.htmlLang) {
    items.push({
      domain: curr.domain,
      field: "html[lang]",
      severity: "warning",
      previous: prev.htmlLang || "(missing)",
      current: curr.htmlLang || "(missing)",
      provenance: "measured",
    });
  }

  if (prev.llmsTxtPresent && !curr.llmsTxtPresent) {
    items.push({
      domain: curr.domain,
      field: "/llms.txt",
      severity: "warning",
      previous: "Present",
      current: "Missing",
      provenance: "measured",
    });
  } else if (!prev.llmsTxtPresent && curr.llmsTxtPresent) {
    items.push({
      domain: curr.domain,
      field: "/llms.txt",
      severity: "improved",
      previous: "Missing",
      current: "Present",
      provenance: "measured",
    });
  }

  if (prev.geoScore - curr.geoScore > 10) {
    items.push({
      domain: curr.domain,
      field: "geoScore",
      severity: "warning",
      previous: `${prev.geoScore}/100`,
      current: `${curr.geoScore}/100`,
      provenance: "measured",
    });
  }

  return items;
}
