#!/usr/bin/env tsx
/**
 * De-duplicate src/data/trained-properties.json without losing client data.
 *
 * Every merge, city change, category normalization and removal is written to
 * docs/roster-merge-log.md. Re-running the script is idempotent.
 *
 * Usage: npx tsx scripts/dedupe-roster.ts [--write]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeCategory,
  rosterSchema,
  type RosterEntry,
} from "../src/lib/roster-schema";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = join(root, "src/data/trained-properties.json");
const logPath = join(root, "docs/roster-merge-log.md");
const write = process.argv.includes("--write");

const NON_CLIENT_NAMES = new Set(["Template", "Nurunnobe Jisan"]);
const NON_MANAGEMENT_TAGS = /^(vanity|brand|seo\/geo|ppc|\d{4} to now)$/i;

interface WorkingRow extends RosterEntry {
  aliases: string[];
}

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function urlKey(raw: string): string {
  try {
    const url = new URL(raw);
    const path = url.pathname
      .toLowerCase()
      .replace(/\/+$/, "")
      .replace(/\/overview$/, "");
    return `url:${url.hostname.toLowerCase().replace(/^www\./, "")}${path}`;
  } catch {
    return `name:${normalizeName(raw)}`;
  }
}

function splitTag(name: string): { label: string; tag: string | null } {
  const match = name.match(/\s*\(([^()]*)\)\s*$/);
  if (!match || !match[1]) return { label: name.trim(), tag: null };
  const tag = match[1].trim();
  return { label: name.slice(0, match.index).trim() || name.trim(), tag };
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
}

function joinUnique(...parts: Array<string | undefined>): string {
  return unique((parts ?? []).filter(Boolean) as string[]).join("; ");
}

function preferredName(names: string[]): string {
  return [...names].sort((a, b) => {
    const aScore = (/\([^)]*\)$/.test(a) ? 0 : 2) + a.length / 1000;
    const bScore = (/\([^)]*\)$/.test(b) ? 0 : 2) + b.length / 1000;
    return bScore - aScore;
  })[0];
}

const raw = JSON.parse(readFileSync(dataPath, "utf8")) as Array<Record<string, unknown>>;
const cityVocabulary = unique(
  raw.map((r) => String(r.city ?? "")).filter(Boolean),
).sort((a, b) => b.length - a.length);

const removals: string[] = [];
const merges: Array<{ kept: string; removed: string }> = [];
const cityChanges: Array<{ name: string; from: string; to: string; evidence: string }> = [];
const categoryChanges: Array<{ name: string; from: string; to: string }> = [];
const tagMoves: Array<{ name: string; tag: string; field: "managementCompany" | "notes" }> = [];

function toRow(source: Record<string, unknown>): WorkingRow {
  const { label, tag } = splitTag(String(source.name ?? ""));
  const originalCategory = String(source.category ?? "");
  const category = normalizeCategory(originalCategory);
  if (category !== originalCategory) {
    categoryChanges.push({ name: label, from: originalCategory || "(blank)", to: category });
  }
  const row: WorkingRow = {
    name: label,
    url: String(source.url ?? ""),
    brand: String(source.brand ?? ""),
    city: String(source.city ?? ""),
    state: String(source.state ?? ""),
    propertyType: String(source.propertyType ?? ""),
    category,
    projectType: String(source.projectType ?? ""),
    status: String(source.status ?? ""),
    managementGroup: String(source.managementGroup ?? ""),
    managementCompany: "",
    slidesUrl: String(source.slidesUrl ?? ""),
    backlinkSlidesUrl: String(source.backlinkSlidesUrl ?? ""),
    notes: String(source.notes ?? ""),
    platforms: Array.isArray(source.platforms) ? source.platforms.map(String) : [],
    aliases: [String(source.name ?? "")],
  };
  if (tag) {
    const field = NON_MANAGEMENT_TAGS.test(tag) ? "notes" : "managementCompany";
    if (field === "managementCompany") row.managementCompany = tag;
    else row.notes = [row.notes, `Source label: (${tag})`].filter(Boolean).join(" · ");
    tagMoves.push({ name: label, tag, field });
  }
  return row;
}

const mergedAway = new Set<WorkingRow>();

function merge(target: WorkingRow, source: WorkingRow) {
  const canonical = splitTag(preferredName([...target.aliases, ...source.aliases])).label;
  merges.push({ kept: canonical, removed: preferredName(source.aliases) });
  mergedAway.add(source);
  for (const field of [
    "url", "brand", "city", "state", "propertyType", "projectType", "status",
    "managementGroup", "managementCompany", "slidesUrl", "backlinkSlidesUrl", "notes",
  ] as const) {
    if (source[field] && source[field] !== target[field]) {
      const existing = String(target[field] ?? "");
      const incoming = String(source[field]);
      if (existing) {
        target.notes = [target.notes, `Merged ${field} from ${preferredName(source.aliases)}: ${incoming}`]
          .filter(Boolean)
          .join(" · ");
      } else {
        Object.assign(target, { [field]: incoming });
      }
    }
  }
  target.platforms = unique([...target.platforms, ...source.platforms]);
  target.aliases = unique([...target.aliases, ...source.aliases]);
}

const groups: WorkingRow[] = [];
const keyMap = new Map<string, WorkingRow>();

for (const entry of raw) {
  const name = String(entry.name ?? "").trim();
  if (NON_CLIENT_NAMES.has(name)) {
    removals.push(name);
    continue;
  }
  const row = toRow(entry);
  const key = row.url ? urlKey(row.url) : `name:${normalizeName(row.name)}`;
  const existing = keyMap.get(key);
  if (existing) merge(existing, row);
  else {
    keyMap.set(key, row);
    groups.push(row);
  }
}

// A vanity URL and a brand-hosted URL can describe the same property; merging
// by normalized name catches those and the no-URL duplicates from the source.
const nameIndex = new Map<string, WorkingRow>();
for (const group of groups) {
  for (const alias of group.aliases) {
    const key = normalizeName(alias);
    const existing = nameIndex.get(key);
    if (existing && existing !== group) merge(existing, group);
    else nameIndex.set(key, existing ?? group);
  }
}

const cleaned = groups
  .filter((row) => !mergedAway.has(row))
  .map((row) => {
    const name = splitTag(preferredName(row.aliases)).label;
    for (const candidate of [name, ...row.url.split("/").filter(Boolean)]) {
      const matches = cityVocabulary.filter((city) => {
        const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${escaped}\\b`, "i").test(candidate);
      });
      // If the existing city is one of the cities named by the row, leave it
      // alone — do not guess between "Boston" and "Cambridge".
      if (matches.some((city) => city.toLowerCase() === row.city.toLowerCase())) continue;
      const replacement = matches.find((city) => city.toLowerCase() !== row.city.toLowerCase());
      if (replacement) {
        cityChanges.push({
          name,
          from: row.city || "(blank)",
          to: replacement,
          evidence: candidate === name ? `name: ${name}` : `URL path: ${row.url}`,
        });
        row.city = replacement;
        break;
      }
    }
    return rowSchemaSafe({
      ...row,
      name,
      managementCompany: joinUnique(row.managementCompany, row.managementGroup),
    });
  });

function rowSchemaSafe(row: WorkingRow): RosterEntry {
  const parsed = rosterSchema.safeParse([row]);
  if (!parsed.success) {
    throw new Error(`Invalid roster row ${row.name}: ${parsed.error.message}`);
  }
  const result = parsed.data[0];
  if (!result) throw new Error(`Invalid roster row ${row.name}`);
  return result;
}

const output = rosterSchema.parse(cleaned);

const lines = [
  "# Client roster merge log",
  "",
  "Generated by `npx tsx scripts/dedupe-roster.ts --write`. No client data is",
  "deleted: every removed row, merge, tag move and city correction is listed.",
  "",
  `Source rows: ${raw.length}. Cleaned rows: ${output.length}.`,
  "",
  "## Removed non-client rows",
  "",
  ...(removals.length ? removals.map((name) => `- Removed (not a client): ${name}`) : ["- None."]),
  "",
  "## Merges (kept ← removed)",
  "",
  ...(merges.length ? merges.map((m) => `- ${m.kept} ← ${m.removed}`) : ["- None."]),
  "",
  "## Management tags moved out of names",
  "",
  ...(tagMoves.length
    ? tagMoves.map((t) => `- ${t.name}: (${t.tag}) → ${t.field}`)
    : ["- None."]),
  "",
  "## City corrections (from name or URL path)",
  "",
  ...(cityChanges.length
    ? cityChanges.map((c) => `- ${c.name}: ${c.from} → ${c.to} (${c.evidence})`)
    : ["- None."]),
  "",
  "## Category normalizations",
  "",
  ...(categoryChanges.length
    ? categoryChanges.map((c) => `- ${c.name}: ${c.from} → ${c.to}`)
    : ["- None."]),
  "",
];

if (write) {
  writeFileSync(dataPath, `${JSON.stringify(output, null, 2)}\n`);
  writeFileSync(logPath, lines.join("\n"));
}

console.log((process.argv.includes("--verbose") ? lines : lines.slice(0, 8)).join("\n"));
console.log(
  `merges=${merges.length} removals=${removals.length} cityChanges=${cityChanges.length} categoryChanges=${categoryChanges.length} write=${write}`,
);
