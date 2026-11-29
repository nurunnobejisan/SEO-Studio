#!/usr/bin/env tsx
/**
 * Hygiene & deduplication script for property datasets (defaults to demo-properties.json).
 *
 * Also guards against private client datasets (`src/data/trained-properties.json`,
 * `src/config/properties.json`) being re-introduced into the working tree.
 *
 * Rules:
 *   1. Remove entries where `name === "Template"` or (`url === ""` and `city === ""` and `category === ""`).
 *   2. Exact duplicates = same normalized name (trim, lowercase, collapse spaces)
 *      AND same normalized url (strip protocol, www, trailing slash):
 *      keep the record with the most non-empty fields and merge unique `platforms`.
 *   3. Same name but DIFFERENT category/url (e.g. Soft Brand.com vs Soft Vanity)
 *      are intentional: keep all variants and print them as "review" lines.
 *
 * Usage:
 *   npx tsx scripts/dedupe-trained-properties.ts           # clean in-place
 *   npx tsx scripts/dedupe-trained-properties.ts --check   # exit 1 if dirty
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface TrainedPropertyRecord {
  name: string;
  brand?: string;
  city?: string;
  state?: string;
  url?: string;
  propertyType?: string;
  category?: string;
  projectType?: string;
  status?: string;
  managementGroup?: string;
  platforms?: string[];
  [key: string]: unknown;
}

export interface ReviewGroup {
  normalizedName: string;
  entries: TrainedPropertyRecord[];
}

export interface DedupeResult {
  beforeCount: number;
  afterCount: number;
  removedPlaceholders: TrainedPropertyRecord[];
  exactDuplicatesRemoved: number;
  reviewGroups: ReviewGroup[];
  cleaned: TrainedPropertyRecord[];
}

export function normalizePropertyName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalizePropertyUrl(url: string | null | undefined): string {
  return (url ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

export function isPlaceholderProperty(entry: TrainedPropertyRecord): boolean {
  const name = (entry.name ?? "").trim();
  if (name === "Template" || normalizePropertyName(name) === "template") {
    return true;
  }
  const urlEmpty = (entry.url ?? "").trim() === "";
  const cityEmpty = (entry.city ?? "").trim() === "";
  const categoryEmpty = (entry.category ?? "").trim() === "";
  return urlEmpty && cityEmpty && categoryEmpty;
}

export function countNonEmptyFields(entry: TrainedPropertyRecord): number {
  let count = 0;
  for (const value of Object.values(entry)) {
    if (typeof value === "string") {
      if (value.trim().length > 0) count += 1;
    } else if (Array.isArray(value)) {
      if (value.length > 0) count += 1;
    } else if (value !== null && value !== undefined) {
      count += 1;
    }
  }
  return count;
}

function mergePlatforms(records: TrainedPropertyRecord[]): string[] | undefined {
  const merged: string[] = [];
  const seen = new Set<string>();
  let hadPlatformsField = false;

  for (const rec of records) {
    if (Array.isArray(rec.platforms)) {
      hadPlatformsField = true;
      for (const p of rec.platforms) {
        const trimmed = typeof p === "string" ? p.trim() : "";
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          merged.push(trimmed);
        }
      }
    }
  }

  return hadPlatformsField ? merged : undefined;
}

export function dedupeTrainedProperties(records: TrainedPropertyRecord[]): DedupeResult {
  const beforeCount = records.length;
  const removedPlaceholders: TrainedPropertyRecord[] = [];
  const keptCandidates: TrainedPropertyRecord[] = [];

  for (const entry of records) {
    if (isPlaceholderProperty(entry)) {
      removedPlaceholders.push(entry);
    } else {
      keptCandidates.push(entry);
    }
  }

  // Group exact duplicates by normalized name + normalized url
  const grouped = new Map<string, TrainedPropertyRecord[]>();
  const orderedKeys: string[] = [];

  for (const entry of keptCandidates) {
    const key = `${normalizePropertyName(entry.name)}::${normalizePropertyUrl(entry.url)}`;
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      grouped.set(key, [entry]);
      orderedKeys.push(key);
    }
  }

  const cleaned: TrainedPropertyRecord[] = [];
  let exactDuplicatesRemoved = 0;

  for (const key of orderedKeys) {
    const bucket = grouped.get(key)!;
    if (bucket.length === 1) {
      cleaned.push(bucket[0]);
      continue;
    }

    exactDuplicatesRemoved += bucket.length - 1;
    let best = bucket[0];
    let bestCount = countNonEmptyFields(best);

    for (let i = 1; i < bucket.length; i++) {
      const candidate = bucket[i];
      const count = countNonEmptyFields(candidate);
      if (count > bestCount) {
        best = candidate;
        bestCount = count;
      }
    }

    const mergedPlatforms = mergePlatforms(bucket);
    const mergedRecord: TrainedPropertyRecord = mergedPlatforms
      ? { ...best, platforms: mergedPlatforms }
      : { ...best };
    cleaned.push(mergedRecord);
  }

  // Identify same-name entries with different category or url for human review
  const byName = new Map<string, TrainedPropertyRecord[]>();
  for (const entry of cleaned) {
    const norm = normalizePropertyName(entry.name);
    const list = byName.get(norm);
    if (list) list.push(entry);
    else byName.set(norm, [entry]);
  }

  const reviewGroups: ReviewGroup[] = [];
  for (const [normalizedName, entries] of byName.entries()) {
    if (entries.length > 1) {
      reviewGroups.push({ normalizedName, entries });
    }
  }

  return {
    beforeCount,
    afterCount: cleaned.length,
    removedPlaceholders,
    exactDuplicatesRemoved,
    reviewGroups,
    cleaned,
  };
}

const DEFAULT_DATA_PATH = path.resolve(process.cwd(), "src/data/demo-properties.json");
const FORBIDDEN_PRIVATE_FILES = [
  "src/data/trained-properties.json",
  "src/config/properties.json",
];

async function findExistingForbiddenFiles(): Promise<string[]> {
  const present: string[] = [];
  for (const rel of FORBIDDEN_PRIVATE_FILES) {
    try {
      await fs.access(path.resolve(process.cwd(), rel));
      present.push(rel);
    } catch {
      // Expected: private client files must stay outside version control.
    }
  }
  return present;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const checkOnly = args.includes("--check");
  const targetPath = args.find((a) => !a.startsWith("--")) ?? DEFAULT_DATA_PATH;

  const raw = await fs.readFile(targetPath, "utf8");
  const parsed = JSON.parse(raw) as TrainedPropertyRecord[];
  const result = dedupeTrainedProperties(parsed);

  console.log(
    `${path.basename(targetPath)}: ${result.beforeCount} before -> ${result.afterCount} after ` +
      `(removed ${result.removedPlaceholders.length} placeholder/empty, ` +
      `merged ${result.exactDuplicatesRemoved} exact duplicate(s))`
  );

  for (const placeholder of result.removedPlaceholders) {
    console.log(
      `  removed: "${placeholder.name}" (url="${placeholder.url ?? ""}", city="${placeholder.city ?? ""}", category="${placeholder.category ?? ""}")`
    );
  }

  for (const group of result.reviewGroups) {
    const variants = group.entries
      .map((e) => `[category="${e.category ?? ""}", url="${e.url ?? ""}"]`)
      .join(" vs ");
    console.log(`review: "${group.entries[0]?.name ?? group.normalizedName}" (${group.entries.length}) -> ${variants}`);
  }

  const forbidden = checkOnly ? await findExistingForbiddenFiles() : [];
  if (forbidden.length > 0) {
    console.error(
      `❌ private property dataset privacy check failed: forbidden file(s) exist in repo: ${forbidden.join(", ")}`
    );
    process.exit(1);
  }

  const isDirty = result.removedPlaceholders.length > 0 || result.exactDuplicatesRemoved > 0;

  if (checkOnly) {
    if (isDirty) {
      console.error(
        `❌ ${path.basename(targetPath)} check failed: ${result.removedPlaceholders.length} placeholder/empty and ${result.exactDuplicatesRemoved} exact duplicate(s) found.`
      );
      process.exit(1);
    }
    console.log(`✅ ${path.basename(targetPath)} check passed (no placeholders, no exact duplicates, no private client JSONs).`);
    return;
  }

  await fs.writeFile(targetPath, `${JSON.stringify(result.cleaned, null, 2)}\n`, "utf8");
  console.log(`✅ Wrote cleaned dataset to ${path.relative(process.cwd(), targetPath)}.`);
}

const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
