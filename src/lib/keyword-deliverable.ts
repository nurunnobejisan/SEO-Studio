import {
  TRAINED_KEYWORD_DELIVERABLES,
  type TrainedKeywordDeliverable,
} from "@/data/trained-keyword-matrices";
import type { KeywordRef, MatrixRow } from "@/lib/types";

/** Strip management tags and punctuation so names can be matched reliably. */
export function normalize(value: string): string {
  return value.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Match a workspace property to a trained keyword deliverable by name, then by
 * host. Returns null — never a different client's matrix — when neither matches.
 */
export function findDeliverable(property: {
  name?: string | null;
  url?: string | null;
}): TrainedKeywordDeliverable | null {
  const name = normalize(property.name ?? "");
  const host = property.url ? hostname(property.url) : "";
  return (
    (name
      ? TRAINED_KEYWORD_DELIVERABLES.find((d) => normalize(d.propertyName) === name)
      : undefined) ??
    (host
      ? TRAINED_KEYWORD_DELIVERABLES.find((d) => d.url && hostname(d.url) === host)
      : undefined) ??
    null
  );
}

export function hasMatrixFor(property: {
  name?: string | null;
  url?: string | null;
}): boolean {
  return (findDeliverable(property)?.matrix.length ?? 0) > 0;
}

/** Convert a trained deliverable into the Studio's approval-matrix shape. */
export function matrixRowsFor(property: {
  name?: string | null;
  url?: string | null;
}): MatrixRow[] {
  const deliverable = findDeliverable(property);
  if (!deliverable) return [];
  const byPage = new Map<string, MatrixRow>();
  deliverable.matrix.forEach((row, index) => {
    const key = `${row.pageId}|${row.path}`;
    let target = byPage.get(key);
    if (!target) {
      target = {
        pageId: row.pageId,
        path: row.path,
        title: row.pageName,
        primary: null,
        secondary: null,
        alternatives: [],
        exceptionCandidate: null,
        flags: [],
        status: "approved",
      };
      byPage.set(key, target);
    }
    const ref: KeywordRef = {
      id: `${deliverable.id}-${index}`,
      keyword: row.keyword,
      volume: row.volume,
      kd: row.kd,
    };
    if (!target.primary) target.primary = ref;
    else if (!target.secondary) target.secondary = ref;
    else target.alternatives.push(ref);
  });
  return [...byPage.values()];
}
