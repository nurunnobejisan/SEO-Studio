import {
  TRAINED_KEYWORD_DELIVERABLES,
  type TrainedKeywordDeliverable,
} from "@/data/trained-keyword-matrices";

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
