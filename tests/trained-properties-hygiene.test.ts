import { describe, expect, it } from "vitest";
import trainedProperties from "../src/data/trained-properties.json";
import {
  analyzeTrainedProperties,
  cleanTrainedProperties,
  type TrainedPropertyRecord,
} from "../src/data/property-hygiene";

const LIST = trainedProperties as TrainedPropertyRecord[];

describe("trained-properties.json hygiene", () => {
  it("has no template placeholders or empty-url stub duplicates", () => {
    const report = analyzeTrainedProperties(LIST);
    expect(report.placeholders.map((i) => LIST[i].name)).toEqual([]);
    expect(report.stubs.map((s) => s.name)).toEqual([]);
  });

  it("keeps same-name properties that differ in url/category for human review only", () => {
    // These are intentional or unresolved (vanity vs brand.com, conflicting
    // codes). Changing this list should be a deliberate data decision.
    const names = analyzeTrainedProperties(LIST).review.map((r) => r.name).sort();
    expect(names).toEqual(
      [
        "AC Hotel Bozeman Downtown",
        "Embassy Suites by Hilton Minneapolis Downtown",
        "Renaissance Shoals Resort & Spa",
        "The Grand Hotel Golf Resort & Spa (PCH)",
      ].sort(),
    );
  });
});

describe("property hygiene rules", () => {
  const base = { brand: "Independent", state: "", propertyType: "" };

  it("removes template rows and empty-url stubs, never real records without a url", () => {
    const list: TrainedPropertyRecord[] = [
      { ...base, name: "Template", url: "", city: "", category: "" },
      { ...base, name: "Hotel A", url: "", city: "", category: "SMB Independent" },
      { ...base, name: "Hotel A", url: "https://a.com/", city: "X", category: "SMB Independent" },
      { ...base, name: "Aloft Somewhere", url: "", city: "", category: "" }, // real, just incomplete
      { ...base, name: "Vanity", url: "https://v.com", city: "Y", category: "Soft Vanity" },
      { ...base, name: "Vanity", url: "https://brand.com/v", city: "Y", category: "Soft Brand.com" },
    ];
    const cleaned = cleanTrainedProperties(list).map((p) => `${p.name}|${p.url}`);
    expect(cleaned).toEqual([
      "Hotel A|https://a.com/",
      "Aloft Somewhere|",
      "Vanity|https://v.com",
      "Vanity|https://brand.com/v",
    ]);
    expect(analyzeTrainedProperties(list).review).toHaveLength(1);
  });
});
