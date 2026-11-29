import { describe, expect, it } from "vitest";
import trainedProperties from "@/data/trained-properties.json";
import {
  dedupeTrainedProperties,
  isPlaceholderProperty,
  normalizePropertyName,
  normalizePropertyUrl,
  type TrainedPropertyRecord,
} from "../scripts/dedupe-trained-properties";

describe("trained-properties.json dataset hygiene (A4)", () => {
  const rows = trainedProperties as TrainedPropertyRecord[];

  it("contains trained property records and zero Template or empty placeholder entries", () => {
    expect(rows.length).toBeGreaterThan(200);
    const placeholders = rows.filter((entry) => isPlaceholderProperty(entry));
    expect(placeholders).toEqual([]);
  });

  it("contains zero exact duplicates (same normalized name AND normalized url)", () => {
    const seen = new Map<string, TrainedPropertyRecord>();
    const dupes: Array<{ key: string; first: string; second: string }> = [];

    for (const row of rows) {
      const key = `${normalizePropertyName(row.name)}::${normalizePropertyUrl(row.url)}`;
      const prev = seen.get(key);
      if (prev) {
        dupes.push({ key, first: prev.name, second: row.name });
      } else {
        seen.set(key, row);
      }
    }

    expect(dupes).toEqual([]);
  });

  it("has no remaining exact duplicates or same-name review groups", () => {
    // The client-roster cleanup (fix #16) already merged the intentional
    // variants and recorded every merge in docs/roster-merge-log.md.
    const result = dedupeTrainedProperties(rows);
    expect(result.removedPlaceholders).toHaveLength(0);
    expect(result.exactDuplicatesRemoved).toBe(0);
    expect(result.reviewGroups.length).toBe(0);
  });
});

describe("dedupeTrainedProperties unit behavior", () => {
  it("removes Template and empty-url/city/category placeholders, merges exact dupes, and preserves distinct variants", () => {
    const sample: TrainedPropertyRecord[] = [
      { name: "Template", url: "", city: "", category: "" },
      { name: "Empty Row", url: "", city: "", category: "" },
      {
        name: "Grand Hotel",
        url: "http://www.grandhotel.com/",
        city: "Portland",
        state: "OR",
        category: "Soft Vanity",
        platforms: ["chatgpt"],
      },
      {
        name: "  grand   hotel ",
        url: "https://grandhotel.com",
        city: "",
        state: "",
        category: "Soft Vanity",
        platforms: ["gemini", "chatgpt"],
      },
      {
        name: "Grand Hotel",
        url: "https://www.marriott.com/grand-hotel",
        city: "Portland",
        state: "OR",
        category: "Soft Brand.com",
        platforms: ["ai_overview"],
      },
    ];

    const res = dedupeTrainedProperties(sample);
    expect(res.beforeCount).toBe(5);
    expect(res.afterCount).toBe(2);
    expect(res.removedPlaceholders).toHaveLength(2);
    expect(res.exactDuplicatesRemoved).toBe(1);
    expect(res.reviewGroups).toHaveLength(1);
    expect(res.cleaned[0]?.city).toBe("Portland");
    expect(res.cleaned[0]?.platforms).toEqual(["chatgpt", "gemini"]);
    expect(res.cleaned[1]?.category).toBe("Soft Brand.com");
  });
});
