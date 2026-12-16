export type SearchIntent =
  | "Informational"
  | "Commercial"
  | "Transactional"
  | "Navigational"
  | "Local/Bangla";

export interface MergedKeywordRow {
  keyword: string;
  position: number;
  previousPosition: number | null;
  delta: number | null;
  url: string;
  intent: SearchIntent;
  sourceFile: string;
  provenance: "measured";
}

export function normalizeKeyword(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

export function classifyIntent(keyword: string): SearchIntent {
  const k = normalizeKeyword(keyword);
  if (/[\u0980-\u09FF]|dhaka|chittagong|sylhet|bangladesh|near me|bd\b/i.test(k)) {
    return "Local/Bangla";
  }
  if (/\b(buy|book|booking|price|pricing|order|deal|discount|reserve|tariffs?)\b/i.test(k)) {
    return "Transactional";
  }
  if (/\b(best|top|review|vs|compare|comparison|alternative|luxury|boutique)\b/i.test(k)) {
    return "Commercial";
  }
  if (/\b(login|sign in|official|website|contact|address|phone)\b/i.test(k)) {
    return "Navigational";
  }
  return "Informational";
}

export function mergeSemrushRows(
  rows: Array<{
    keyword: string;
    position: number;
    previousPosition?: number | null;
    url?: string;
    sourceFile: string;
  }>
): MergedKeywordRow[] {
  const map = new Map<string, MergedKeywordRow>();
  for (const r of rows) {
    const norm = normalizeKeyword(r.keyword);
    if (!norm || !Number.isFinite(r.position) || r.position <= 0) continue;
    const prev = map.get(norm);
    if (!prev || r.position < prev.position) {
      const prevPos = r.previousPosition ?? null;
      map.set(norm, {
        keyword: r.keyword.normalize("NFC").replace(/\s+/g, " ").trim(),
        position: r.position,
        previousPosition: prevPos,
        delta: prevPos !== null ? prevPos - r.position : null,
        url: r.url ?? "",
        intent: classifyIntent(r.keyword),
        sourceFile: r.sourceFile,
        provenance: "measured",
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.position - b.position);
}
