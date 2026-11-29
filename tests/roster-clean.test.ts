import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import roster from "@/data/trained-properties.json";
import {
  ROSTER_CATEGORIES,
  rosterSchema,
  type RosterEntry,
} from "@/lib/roster-schema";

const root = resolve(__dirname, "..");
const parsed = rosterSchema.parse(roster) as RosterEntry[];

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

function urlKey(raw: string): string {
  try {
    const url = new URL(raw);
    return `url:${url.hostname.toLowerCase().replace(/^www\./, "")}${url.pathname
      .toLowerCase()
      .replace(/\/+$/, "")
      .replace(/\/overview$/, "")}`;
  } catch {
    return `name:${normalizeName(raw)}`;
  }
}

function keyFor(row: RosterEntry): string {
  return row.url ? urlKey(row.url) : `name:${normalizeName(row.name)}`;
}

describe("cleaned client roster", () => {
  it("validates every row against the normalized category enum", () => {
    expect(parsed.length).toBeGreaterThan(250);
    for (const row of parsed) {
      expect(ROSTER_CATEGORIES, row.name).toContain(row.category);
    }
    expect(new Set(parsed.map((r) => r.category)).size).toBeLessThanOrEqual(ROSTER_CATEGORIES.length);
  });

  it("has no duplicate normalized host+path or duplicate unnamed client", () => {
    const seen = new Set<string>();
    for (const row of parsed) {
      const key = keyFor(row);
      expect(seen.has(key), `${row.name} duplicates ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it("removed only the logged non-client rows", () => {
    const names = parsed.map((r) => r.name);
    expect(names).not.toContain("Template");
    expect(names).not.toContain("Nurunnobe Jisan");
    const log = readFileSync(join(root, "docs/roster-merge-log.md"), "utf8");
    expect(log).toContain("Removed (not a client): Template");
    expect(log).toContain("Removed (not a client): Nurunnobe Jisan");
    expect(log).toContain("## Merges (kept ← removed)");
    expect(log).toContain("←");
  });

  it("fixed the Boulder rows flagged with Denver and kept a city-change record", () => {
    for (const name of ["Renaissance Boulder Flatiron Hotel", "Embassy Suites by Hilton Boulder"]) {
      expect(parsed.find((r) => r.name === name)?.city).toBe("Boulder");
    }
    const log = readFileSync(join(root, "docs/roster-merge-log.md"), "utf8");
    expect(log).toContain("Renaissance Boulder Flatiron Hotel: Denver → Boulder");
    expect(log).toContain("Embassy Suites by Hilton Boulder: Denver → Boulder");
  });

  it("exposes an idempotent dedupe script", () => {
    const script = readFileSync(join(root, "scripts/dedupe-roster.ts"), "utf8");
    expect(script).toContain("docs/roster-merge-log.md");
    expect(script).toContain("managementCompany");
    expect(script).toContain("normalizeCategory");
  });

  it("validates the roster in the product search route", () => {
    const route = readFileSync(
      join(root, "src/app/api/properties/search/route.ts"),
      "utf8",
    );
    expect(route).toContain('from "@/lib/roster-schema"');
    expect(route).toMatch(/rosterSchema\.parse\(/);
  });
});
