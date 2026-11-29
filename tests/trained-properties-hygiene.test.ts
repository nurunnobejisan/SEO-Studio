/**
 * Trained-properties hygiene.
 *
 * src/data/trained-properties.json must not accumulate same-name duplicates.
 * Pairs listed in KNOWN_REVIEW_PAIRS are already queued for an owner decision
 * (see scripts/check-trained-properties.ts) — the owner decides which record is
 * canonical; this test only prevents NEW duplicate names from slipping in.
 *
 * After the owner decides on a pair: fix the JSON, remove the name from
 * KNOWN_REVIEW_PAIRS here and in scripts/check-trained-properties.ts.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { collectReviewPairs, KNOWN_REVIEW_PAIRS } from "../scripts/check-trained-properties";

interface TrainedProperty {
  name: string;
}

const DATA_PATH = resolve(process.cwd(), "src/data/trained-properties.json");

describe("trained-properties hygiene", () => {
  it("has no same-name pairs beyond the known review set", () => {
    const properties = JSON.parse(readFileSync(DATA_PATH, "utf8")) as TrainedProperty[];
    const pairs = collectReviewPairs(properties as never);
    const unknown = pairs.filter((pair) => !pair.known);

    expect(
      unknown.map((pair) => pair.name),
      `New same-name properties found: ${unknown.map((p) => p.name).join(", ")}. ` +
        "Decide the canonical record, fix the JSON, and extend KNOWN_REVIEW_PAIRS only for genuine owner-review cases.",
    ).toEqual([]);
  });

  it("every known review pair is still present (remove entries after the owner decides)", () => {
    const properties = JSON.parse(readFileSync(DATA_PATH, "utf8")) as TrainedProperty[];
    const names = new Set(properties.map((property) => property.name));
    for (const name of KNOWN_REVIEW_PAIRS) {
      expect(
        names.has(name),
        `"${name}" is listed in KNOWN_REVIEW_PAIRS but no longer duplicated — remove it from the review list.`,
      ).toBe(true);
    }
  });
});
