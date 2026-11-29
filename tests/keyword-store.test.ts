import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { KeywordsPageClient } from "@/components/pages/KeywordsPageClient";
import { TRAINED_KEYWORD_DELIVERABLES } from "@/data/trained-keyword-matrices";
import { DEMO_BANNER_TEXT, DEMO_PROPERTY_LABEL, propertyEmptyMessage, type KeywordRow } from "@/lib/keywords/schemas";
import { DEMO_SELECTOR_LABEL, toDemoDataset } from "@/lib/keywords/demo";
import {
  keywordStorageKey,
  normalizePropertyIdentity,
  propertyDisplayName,
} from "@/lib/keywords/identity";
import {
  MAX_IMPORT_FILE_BYTES,
  detectImportColumns,
  parseImportFile,
  validateImportRows,
} from "@/lib/keywords/import";
import { readKeywordDataset, upsertKeywordRows, writeKeywordDataset, type KeywordStorage } from "@/lib/keywords/store";

vi.mock("@/components/shell/WorkspaceContext", () => ({
  useWorkspace: () => ({
    activeProperty: {
      name: "Sunset Resort",
      brand: "Sunset",
      city: "Panama City Beach",
      state: "FL",
      url: "https://www.example.com/hotel/",
    },
  }),
}));

class MemoryStorage implements KeywordStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.has(key) ? this.values.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  get keys(): string[] {
    return [...this.values.keys()];
  }
}

const propertyA = { name: "Sunset Resort", url: "https://www.example.com/hotel/" };
const propertyB = { name: "Sunset Resort", url: "https://www.example.com/hotel/spa/" };
const propertyC = { name: "Bay Hotel", url: "https://www.example.org/" };

function row(keyword: string, overrides: Partial<KeywordRow> = {}): KeywordRow {
  return {
    id: `import:${keyword}`,
    keyword,
    volume: 100,
    kd: 40,
    bucketId: "hotel",
    bucketName: "Hotel",
    bucketSource: "keyword",
    intent: null,
    position: null,
    provenance: "imported",
    sourceFiles: ["semrush.csv"],
    pagePath: null,
    rationale: null,
    placement: null,
    evidence: [],
    score: null,
    ...overrides,
  };
}

function buffer(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe("per-property keyword store", () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it("normalizes identity as name + url and keeps a versioned key per property", () => {
    expect(normalizePropertyIdentity(propertyA)).toEqual({
      name: "sunset resort",
      url: "https://example.com/hotel",
    });
    expect(keywordStorageKey(propertyA)).not.toBe(keywordStorageKey(propertyB));
    expect(keywordStorageKey(propertyA)).not.toBe(keywordStorageKey(propertyC));
    expect(keywordStorageKey(propertyA)).toContain("seo_studio_keywords_v1");
  });

  it("never leaks another property's rows, even for the same property name", () => {
    writeKeywordDataset(propertyA, [row("sunset resort rooms")], {}, storage);
    writeKeywordDataset(propertyB, [row("sunset resort spa treatments")], {}, storage);
    writeKeywordDataset(propertyC, [row("bay hotel suites")], {}, storage);

    const a = readKeywordDataset(propertyA, storage);
    expect(a?.rows.map((item) => item.keyword)).toEqual(["sunset resort rooms"]);
    expect(readKeywordDataset(propertyB, storage)?.rows.map((item) => item.keyword)).toEqual([
      "sunset resort spa treatments",
    ]);
    expect(storage.keys).toHaveLength(3);
  });

  it("discards tampered or malformed payloads instead of borrowing data", () => {
    const valid = writeKeywordDataset(propertyA, [row("only for a")], {}, storage);
    storage.setItem(
      keywordStorageKey(propertyB),
      JSON.stringify({ ...valid, property: normalizePropertyIdentity(propertyA) }),
    );
    expect(readKeywordDataset(propertyB, storage)).toBeNull();

    storage.setItem(keywordStorageKey(propertyC), "{not json");
    expect(readKeywordDataset(propertyC, storage)).toBeNull();
  });

  it("merges incoming rows only into the active property's bucket", () => {
    writeKeywordDataset(propertyA, [row("existing term"), row("duplicate", { volume: 10 })], {}, storage);
    writeKeywordDataset(propertyB, [row("other property term")], {}, storage);

    const merged = upsertKeywordRows(propertyA, [row("Duplicate", { volume: 99 }), row("new term")], {}, storage);
    expect(merged.rows.map((item) => item.keyword).sort()).toEqual(["Duplicate", "existing term", "new term"]);
    expect(merged.rows.find((item) => item.keyword === "Duplicate")?.volume).toBe(99);
    expect(readKeywordDataset(propertyB, storage)?.rows.map((item) => item.keyword)).toEqual(["other property term"]);
  });
});

describe("import validation", () => {
  it("maps columns and rejects invalid rows with line-numbered reasons", () => {
    const csv = [
      "Keyword,Volume,KD,Position,Intent,Group",
      "oceanfront hotel,1.2K,42,3,booking,Beachfront",
      "dog friendly hotel,,n/a,,,,",
      "bad hotel,abc,120,,,,",
      ",100,20,,,",
    ].join("\n");
    const parsed = parseImportFile("semrush.csv", buffer(csv));
    const mapping = detectImportColumns(parsed.headers);
    expect(mapping).toMatchObject({ keyword: 0, volume: 1, kd: 2, position: 3, intent: 4, bucket: 5 });

    const result = validateImportRows(parsed, mapping);
    expect(result.accepted).toBe(2);
    expect(result.rejected).toBe(2);
    expect(result.errors.some((issue) => issue.row === 4 && /Volume "abc"/.test(issue.message))).toBe(true);
    expect(result.errors.some((issue) => issue.row === 4 && /KD "120"/.test(issue.message))).toBe(true);
    expect(result.errors.some((issue) => issue.row === 5 && /Keyword is required/.test(issue.message))).toBe(true);

    const oceanfront = result.rows.find((item) => item.keyword === "oceanfront hotel");
    expect(oceanfront?.volume).toBe(1200);
    expect(oceanfront?.kd).toBe(42);
    expect(oceanfront?.provenance).toBe("imported");
    expect(oceanfront?.bucketName).toBe("Beachfront / Oceanfront");

    const dogFriendly = result.rows.find((item) => item.keyword === "dog friendly hotel");
    expect(dogFriendly?.volume).toBeNull();
    expect(dogFriendly?.kd).toBeNull();
    expect(dogFriendly?.position).toBeNull();
  });

  it("parses JSON and XLSX exports with unavailable metrics left null", () => {
    const json = JSON.stringify({ keywords: [{ keyword: "rooftop bar", group: "Rooftop Bar" }] });
    const jsonResult = validateImportRows(
      parseImportFile("ahrefs.json", buffer(json)),
      detectImportColumns(parseImportFile("ahrefs.json", buffer(json)).headers),
    );
    expect(jsonResult.rows[0]).toMatchObject({
      keyword: "rooftop bar",
      volume: null,
      kd: null,
      provenance: "imported",
      bucketName: "Rooftop Bar",
    });

    const sheet = XLSX.utils.aoa_to_sheet([
      ["Keyword", "Search Volume", "Keyword Difficulty"],
      ["wedding venues", "90", "11"],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Export");
    const output = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const xlsxBytes = new Uint8Array(output as ArrayBuffer).buffer;
    const xlsxParsed = parseImportFile("gsc.xlsx", xlsxBytes);
    const xlsxResult = validateImportRows(xlsxParsed, detectImportColumns(xlsxParsed.headers));
    expect(xlsxResult.rows[0]).toMatchObject({ keyword: "wedding venues", volume: 90, kd: 11 });
  });

  it("caps file size and row count with an explicit summary", () => {
    expect(() => parseImportFile("huge.csv", new ArrayBuffer(MAX_IMPORT_FILE_BYTES + 1))).toThrow(/too large/i);

    const lines = ["Keyword,Volume,KD", ...Array.from({ length: 5_002 }, (_, index) => `term ${index},10,20`)];
    const parsed = parseImportFile("many.csv", buffer(lines.join("\n")));
    expect(parsed.truncated).toBe(true);
    const result = validateImportRows(parsed, detectImportColumns(parsed.headers));
    expect(result.accepted).toBe(5_000);
    expect(result.errors[0]?.message).toMatch(/exceeds 5,000 data rows/);
  });
});

describe("demo labelling and empty state", () => {
  it("uses the exact empty-state message for the active property", () => {
    expect(propertyEmptyMessage("Sunset Resort")).toBe(
      "No keyword data for Sunset Resort. Import a CSV (Semrush / Ahrefs / Google Keyword Planner / GSC export) or run Keyword Discovery.",
    );
  });

  it("marks trained matrices as demo sample data only", () => {
    const demo = toDemoDataset();
    expect(demo.property.name).toBe("demo-property");
    expect(demo.rows.length).toBeGreaterThan(0);
    expect(demo.rows.every((item) => item.provenance === "demo")).toBe(true);
    for (const deliverable of TRAINED_KEYWORD_DELIVERABLES) {
      const rows = toDemoDataset(deliverable).rows;
      expect(rows).toHaveLength(deliverable.matrix.length);
      expect(rows.every((item) => item.provenance === "demo")).toBe(true);
    }
    expect(DEMO_SELECTOR_LABEL).toContain(DEMO_PROPERTY_LABEL);
    expect(DEMO_BANNER_TEXT).toBe("Demo property — sample data, not measured for the active property");
  });

  it("renders the exact empty message and a persistent demo banner", () => {
    const emptyHtml = renderToStaticMarkup(React.createElement(KeywordsPageClient));
    expect(emptyHtml).toContain(propertyEmptyMessage("Sunset Resort"));

    const demoHtml = renderToStaticMarkup(React.createElement(KeywordsPageClient, { initialView: "demo" }));
    expect(demoHtml).toContain(DEMO_BANNER_TEXT);
    expect(demoHtml).toContain(DEMO_SELECTOR_LABEL);
    expect(demoHtml).toContain("Demo sample (not active property)");
    expect(propertyDisplayName({ name: "", url: "" })).toBe("this property");
  });
});
