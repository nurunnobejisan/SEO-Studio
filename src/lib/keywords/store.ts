import { normalizeKeyword } from "@/lib/engine/normalize";
import {
  keywordStorageKey,
  normalizePropertyIdentity,
  propertyIdentityKey,
} from "./identity";
import {
  KEYWORD_DATA_VERSION,
  keywordDatasetSchema,
  type KeywordDataset,
  type KeywordRow,
  type PropertyIdentity,
} from "./schemas";

export interface KeywordStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): KeywordStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads only the exact property's bucket. A malformed payload or a payload
 * whose stored identity differs is discarded — never borrowed from a neighbour.
 */
export function readKeywordDataset(
  identity: PropertyIdentity,
  storage: KeywordStorage | null = defaultStorage(),
): KeywordDataset | null {
  if (!storage || !identity.name || !identity.url) return null;
  const raw = storage.getItem(keywordStorageKey(identity));
  if (!raw) return null;
  try {
    const parsed = keywordDatasetSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const expected = normalizePropertyIdentity(identity);
    const stored = parsed.data.property;
    if (
      stored.name !== expected.name ||
      stored.url !== expected.url ||
      propertyIdentityKey(stored) !== propertyIdentityKey(expected)
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeKeywordDataset(
  identity: PropertyIdentity,
  rows: KeywordRow[],
  options: { sources?: string[]; updatedAt?: string } = {},
  storage: KeywordStorage | null = defaultStorage(),
): KeywordDataset {
  const dataset: KeywordDataset = {
    version: KEYWORD_DATA_VERSION,
    property: normalizePropertyIdentity(identity),
    rows,
    updatedAt: options.updatedAt ?? new Date().toISOString(),
    sources: options.sources ?? [],
  };
  storage?.setItem(keywordStorageKey(identity), JSON.stringify(dataset));
  return dataset;
}

/** Merges rows into this property only, deduplicating by normalized keyword. */
export function upsertKeywordRows(
  identity: PropertyIdentity,
  incoming: KeywordRow[],
  options: { sources?: string[] } = {},
  storage: KeywordStorage | null = defaultStorage(),
): KeywordDataset {
  const existing = readKeywordDataset(identity, storage);
  const byKeyword = new Map<string, KeywordRow>();
  for (const row of existing?.rows ?? []) {
    byKeyword.set(normalizeKeyword(row.keyword), row);
  }
  for (const row of incoming) {
    byKeyword.set(normalizeKeyword(row.keyword), row);
  }
  const sources = [...new Set([...(existing?.sources ?? []), ...(options.sources ?? [])])];
  return writeKeywordDataset(identity, [...byKeyword.values()], { sources }, storage);
}

export function clearKeywordDataset(
  identity: PropertyIdentity,
  storage: KeywordStorage | null = defaultStorage(),
): void {
  storage?.removeItem(keywordStorageKey(identity));
}
