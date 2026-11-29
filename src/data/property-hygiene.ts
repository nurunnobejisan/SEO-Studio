/**
 * Data hygiene for src/data/trained-properties.json (the trained-client list
 * shown in "Pick Trained Client" and the property switcher).
 *
 * Conservative by design — it only removes records that carry no information
 * of their own:
 *   - placeholders: template rows by name ("Template", "Untitled", empty ...)
 *   - stubs: a record with an empty url when another record has the same
 *     name + category AND a url (the stub adds nothing the full record lacks
 *     for selection purposes)
 *
 * Same-name records that differ in url/category are NOT removed: the agency
 * taxonomy deliberately keeps e.g. a vanity domain and a brand.com page as two
 * properties. Those are reported as `review` so a human decides.
 */

export interface TrainedPropertyRecord {
  name: string;
  brand?: string;
  city?: string;
  state?: string;
  url?: string;
  category?: string;
  propertyType?: string;
  managementGroup?: string;
  status?: string;
}

export interface PropertyHygieneReport {
  placeholders: number[];
  stubs: Array<{ index: number; keptIndex: number; name: string }>;
  review: Array<{ name: string; indexes: number[]; differs: string[] }>;
}

const REVIEW_FIELDS = ["url", "category", "propertyType", "brand", "managementGroup", "status"] as const;

export function normalizeName(name: string | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function normalizeUrl(url: string | undefined): string {
  return (url ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

const PLACEHOLDER_NAMES = new Set(["", "template", "untitled", "new property", "tbd"]);

/**
 * Only obvious template rows. A real property with no url/city/category yet
 * (e.g. a "30 Point" project still "To Do") is NOT a placeholder.
 */
function isPlaceholder(p: TrainedPropertyRecord): boolean {
  return PLACEHOLDER_NAMES.has(normalizeName(p.name));
}

export function analyzeTrainedProperties(list: TrainedPropertyRecord[]): PropertyHygieneReport {
  const placeholders: number[] = [];
  const byName = new Map<string, number[]>();

  list.forEach((p, i) => {
    if (isPlaceholder(p)) {
      placeholders.push(i);
      return;
    }
    const key = normalizeName(p.name);
    byName.set(key, [...(byName.get(key) ?? []), i]);
  });

  const stubs: PropertyHygieneReport["stubs"] = [];
  const review: PropertyHygieneReport["review"] = [];

  for (const indexes of byName.values()) {
    if (indexes.length < 2) continue;

    const remaining = [...indexes];
    for (const i of indexes) {
      const p = list[i];
      if (p.url?.trim()) continue;
      const kept = indexes.find(
        (j) => j !== i && list[j].url?.trim() && (list[j].category ?? "") === (p.category ?? ""),
      );
      if (kept !== undefined) {
        stubs.push({ index: i, keptIndex: kept, name: p.name });
        remaining.splice(remaining.indexOf(i), 1);
      }
    }

    if (remaining.length > 1) {
      const differs = REVIEW_FIELDS.filter((field) => {
        const values = new Set(
          remaining.map((j) =>
            field === "url" ? normalizeUrl(list[j].url) : String(list[j][field] ?? "").trim().toLowerCase(),
          ),
        );
        return values.size > 1;
      });
      review.push({ name: list[remaining[0]].name, indexes: remaining, differs });
    }
  }

  return { placeholders, stubs, review };
}

/** Returns the list with placeholders and stubs removed (order preserved). */
export function cleanTrainedProperties<T extends TrainedPropertyRecord>(list: T[]): T[] {
  const { placeholders, stubs } = analyzeTrainedProperties(list);
  const drop = new Set([...placeholders, ...stubs.map((s) => s.index)]);
  return list.filter((_, i) => !drop.has(i));
}
