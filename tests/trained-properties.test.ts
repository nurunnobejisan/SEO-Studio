import { describe, expect, it } from "vitest";
import demoProperties from "@/data/demo-properties.json";
import {
  dedupeTrainedProperties,
  isPlaceholderProperty,
  normalizePropertyName,
  normalizePropertyUrl,
  type TrainedPropertyRecord,
} from "../scripts/dedupe-trained-properties";

describe("demo-properties.json dataset hygiene (W0.3 / A4)", () => {
  const rows = demoProperties as TrainedPropertyRecord[];

  it("contains fictional demo property records and zero Template or empty placeholder entries", () => {
    expect(rows.length).toBeGreaterThanOrEqual(4);
    const placeholders = rows.filter((entry) => isPlaceholderProperty(entry));
    expect(placeholders).toEqual([]);
    for (const row of rows) {
      expect(row.url).toMatch(/\.example\.com/i);
    }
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

  it("runs cleanly through dedupeTrainedProperties with zero removals or duplicates", () => {
    const result = dedupeTrainedProperties(rows);
    expect(result.removedPlaceholders).toHaveLength(0);
    expect(result.exactDuplicatesRemoved).toBe(0);
  });
});

describe("dedupeTrainedProperties unit behavior", () => {
  it("removes Template and empty-url/city/category placeholders, merges exact dupes, and preserves distinct variants", () => {
    const sample: TrainedPropertyRecord[] = [
      { name: "Template", url: "", city: "", category: "" },
      { name: "Empty Row", url: "", city: "", category: "" },
      {
        name: "Harbor Hotel",
        url: "http://www.harborhotel.example.com/",
        city: "Astoria",
        state: "OR",
        category: "Soft Vanity",
        platforms: ["chatgpt"],
      },
      {
        name: "  harbor   hotel ",
        url: "https://harborhotel.example.com",
        city: "",
        state: "",
        category: "Soft Vanity",
        platforms: ["gemini", "chatgpt"],
      },
      {
        name: "Harbor Hotel",
        url: "https://brand.example.com/harbor-hotel",
        city: "Astoria",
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
    expect(res.cleaned[0]?.city).toBe("Astoria");
    expect(res.cleaned[0]?.platforms).toEqual(["chatgpt", "gemini"]);
    expect(res.cleaned[1]?.category).toBe("Soft Brand.com");
  });
});
