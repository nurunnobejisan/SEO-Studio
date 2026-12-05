import type { ReferringDomainRow } from "./types";

function minDate(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

function maxDate(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function prefer(a: string, b: string): string {
  // Prefer non-empty; if both present prefer b (later record) as fresher metadata.
  if (!a) return b;
  if (!b) return a;
  return b;
}

export function mergeReferringDomainRows(rows: ReferringDomainRow[]): ReferringDomainRow[] {
  const map = new Map<string, ReferringDomainRow>();
  for (const row of rows) {
    const key = row.Domain.trim().toLowerCase();
    if (!key) continue;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...row, Domain: key });
      continue;
    }
    existing["Domain ascore"] = Math.max(existing["Domain ascore"], row["Domain ascore"]);
    existing.Backlinks = existing.Backlinks + row.Backlinks;
    existing["First seen"] = minDate(existing["First seen"], row["First seen"]);
    existing["Last seen"] = maxDate(existing["Last seen"], row["Last seen"]);
    existing["IP Address"] = prefer(existing["IP Address"], row["IP Address"]);
    existing.Country = prefer(existing.Country, row.Country);
  }
  return [...map.values()];
}

export interface FilterResult {
  kept: ReferringDomainRow[];
  removed: Array<{ domain: string; ascore: number; reason: string }>;
}

export function filterByAscore(rows: ReferringDomainRow[], threshold = 6): FilterResult {
  const kept: ReferringDomainRow[] = [];
  const removed: FilterResult["removed"] = [];
  for (const row of rows) {
    if (row["Domain ascore"] >= threshold) {
      kept.push(row);
    } else {
      removed.push({
        domain: row.Domain,
        ascore: row["Domain ascore"],
        reason: `Domain ascore ${row["Domain ascore"]} is below threshold ${threshold}.`,
      });
    }
  }
  return { kept, removed };
}

export function sortReferringDomains(rows: ReferringDomainRow[]): ReferringDomainRow[] {
  return [...rows].sort((a, b) => {
    if (b["Domain ascore"] !== a["Domain ascore"]) return b["Domain ascore"] - a["Domain ascore"];
    // tie-break: First seen oldest first
    const aFirst = a["First seen"] || "9999-99-99";
    const bFirst = b["First seen"] || "9999-99-99";
    if (aFirst !== bFirst) return aFirst < bFirst ? -1 : 1;
    return a.Domain.localeCompare(b.Domain);
  });
}

export function bandCounts(rows: ReferringDomainRow[]) {
  const bands = { "6-9": 0, "10-29": 0, "30-49": 0, "50+": 0 };
  for (const row of rows) {
    const s = row["Domain ascore"];
    if (s >= 50) bands["50+"] += 1;
    else if (s >= 30) bands["30-49"] += 1;
    else if (s >= 10) bands["10-29"] += 1;
    else if (s >= 6) bands["6-9"] += 1;
  }
  return bands;
}
