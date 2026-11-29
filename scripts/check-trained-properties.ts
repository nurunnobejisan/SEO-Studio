/**
 * Same-name trained-property review tool.
 *
 * Scans src/data/trained-properties.json for entries that share an identical
 * `name` and prints a field-by-field diff for each pair so the owner can decide
 * which record is canonical (merge, rename, or delete). This tool NEVER edits
 * the data — the grounding rule is that property facts come from the owner, not
 * from guesswork.
 *
 *   npx tsx scripts/check-trained-properties.ts
 *   npx tsx scripts/check-trained-properties.ts --json   # machine-readable
 *
 * Exit code is 0 while known review pairs exist; it becomes 1 if a NEW
 * same-name pair appears that is not in KNOWN_REVIEW_PAIRS below (keep that
 * list in sync with tests/trained-properties-hygiene.test.ts).
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface TrainedProperty {
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
  propertyType: string;
  category: string;
  projectType: string;
  status: string;
  managementGroup?: string;
  platforms?: string[];
}

const DATA_PATH = resolve(process.cwd(), "src/data/trained-properties.json");

/**
 * Pairs already flagged for an owner decision. After the owner decides on a
 * pair, remove its entry here AND in tests/trained-properties-hygiene.test.ts,
 * then fix the JSON.
 *
 * Empty since 2026-11-29: the owner reviewed all six pairs then on record
 * (Grand Hotel PCH, Renaissance Shoals, AC Hotel Bozeman, Embassy Suites
 * Minneapolis mspsees/mspsses, Hotel Elysium, Klondike Cabins) and each pair
 * was resolved by deleting the duplicate record in
 * src/data/trained-properties.json. Any same-name pair appearing again is NEW
 * and fails the hygiene test.
 */
export const KNOWN_REVIEW_PAIRS: readonly string[] = [];

function loadProperties(): TrainedProperty[] {
  return JSON.parse(readFileSync(DATA_PATH, "utf8")) as TrainedProperty[];
}

function groupByName(properties: TrainedProperty[]): Map<string, TrainedProperty[]> {
  const groups = new Map<string, TrainedProperty[]>();
  for (const property of properties) {
    const list = groups.get(property.name) ?? [];
    list.push(property);
    groups.set(property.name, list);
  }
  return groups;
}

function diffFields(a: TrainedProperty, b: TrainedProperty): string[][] {
  const fields: Array<keyof TrainedProperty> = [
    "brand",
    "city",
    "state",
    "url",
    "propertyType",
    "category",
    "projectType",
    "status",
    "managementGroup",
    "platforms",
  ];
  const rows: string[][] = [];
  for (const field of fields) {
    const av = JSON.stringify(a[field] ?? null);
    const bv = JSON.stringify(b[field] ?? null);
    if (av !== bv) {
      rows.push([field, a[field] === "" || a[field] === undefined ? "(empty)" : String(av), String(bv)]);
    }
  }
  return rows;
}

export function collectReviewPairs(properties: TrainedProperty[]): Array<{
  name: string;
  known: boolean;
  entries: TrainedProperty[];
  diffs: string[][];
}> {
  const groups = groupByName(properties);
  const pairs: Array<{
    name: string;
    known: boolean;
    entries: TrainedProperty[];
    diffs: string[][];
  }> = [];
  for (const [name, entries] of groups) {
    if (entries.length < 2) continue;
    pairs.push({
      name,
      known: KNOWN_REVIEW_PAIRS.includes(name),
      entries,
      diffs: diffFields(entries[0], entries[1]),
    });
  }
  return pairs;
}

function main(): void {
  const properties = loadProperties();
  const pairs = collectReviewPairs(properties);
  const unknown = pairs.filter((pair) => !pair.known);
  const asJson = process.argv.includes("--json");

  if (asJson) {
    console.log(JSON.stringify(pairs, null, 2));
  } else {
    console.log(`Trained properties: ${properties.length}`);
    console.log(`Same-name pairs: ${pairs.length} (${pairs.filter((p) => p.known).length} known review pairs, ${unknown.length} NEW)\n`);
    for (const pair of pairs) {
      console.log(`# ${pair.name}${pair.known ? "" : "  [NEW — not in KNOWN_REVIEW_PAIRS]"}`);
      console.log(`  status: ${pair.entries.map((e) => e.status).join(" vs ")}`);
      for (const [field, av, bv] of pair.diffs) {
        console.log(`  ${field.padEnd(16)} A: ${av}`);
        console.log(`${" ".repeat(19)}B: ${bv}`);
      }
      console.log();
    }
  }

  if (unknown.length > 0) {
    console.error(`ERROR: ${unknown.length} new same-name pair(s) need to be added to KNOWN_REVIEW_PAIRS (scripts/check-trained-properties.ts and tests/trained-properties-hygiene.test.ts).`);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1]?.endsWith("check-trained-properties.ts");
if (isDirectRun) {
  main();
}
