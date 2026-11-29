import { describe, expect, it } from "vitest";
import demoProperties from "../src/data/demo-properties.json";
import {
  analyzeTrainedProperties,
  cleanTrainedProperties,
  type TrainedPropertyRecord,
} from "../src/data/property-hygiene";

const LIST = demoProperties as TrainedPropertyRecord[];

describe("demo-properties.json hygiene", () => {
  it("has no template placeholders or empty-url stub duplicates", () => {
    const report = analyzeTrainedProperties(LIST);
    expect(report.placeholders.map((i) => LIST[i].name)).toEqual([]);
    expect(report.stubs.map((s) => s.name)).toEqual([]);
    expect(report.review).toEqual([]);
  });
});

describe("property hygiene rules", () => {
  const base = { brand: "Independent", state: "", propertyType: "" };

  it("removes template rows and empty-url stubs, never real records without a url", () => {
    const list: TrainedPropertyRecord[] = [
      { ...base, name: "Template", url: "", city: "", category: "" },
      { ...base, name: "Hotel Alpha", url: "", city: "", category: "SMB Independent" },
      { ...base, name: "Hotel Alpha", url: "https://alpha.example.com/", city: "Bend", category: "SMB Independent" },
      { ...base, name: "Pine Lodge Draft", url: "", city: "", category: "" },
      { ...base, name: "Vanity", url: "https://vanity.example.com", city: "Bend", category: "Soft Vanity" },
      { ...base, name: "Vanity", url: "https://brand.example.com/v", city: "Bend", category: "Soft Brand.com" },
    ];
    const cleaned = cleanTrainedProperties(list).map((p) => `${p.name}|${p.url}`);
    expect(cleaned).toEqual([
      "Hotel Alpha|https://alpha.example.com/",
      "Pine Lodge Draft|",
      "Vanity|https://vanity.example.com",
      "Vanity|https://brand.example.com/v",
    ]);
    expect(analyzeTrainedProperties(list).review).toHaveLength(1);
  });
});
