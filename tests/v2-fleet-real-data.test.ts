import { describe, expect, it } from "vitest";
import { classifyIntent, mergeSemrushRows, normalizeKeyword } from "../src/core/reports/semrush-merger";
import { POST as exportBundlePost } from "../src/app/api/export/bundle/route";

describe("v2.0 semrush-merger", () => {
  it("deduplicates Unicode NFC Bangla & whitespace variants keeping best rank", () => {
    const merged = mergeSemrushRows([
      { keyword: "  ঢাকা   হোটেল  ", position: 8, sourceFile: "a.csv" },
      { keyword: "ঢাকা হোটেল", position: 3, previousPosition: 7, sourceFile: "b.csv" },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].position).toBe(3);
    expect(merged[0].delta).toBe(4);
    expect(merged[0].intent).toBe("Local/Bangla");
    expect(merged[0].provenance).toBe("measured");
  });

  it("classifies transactional, commercial, navigational, and informational intents", () => {
    expect(normalizeKeyword("  Best  Hotel  ")).toBe("best hotel");
    expect(classifyIntent("book boutique hotel")).toBe("Transactional");
    expect(classifyIntent("best luxury resort")).toBe("Commercial");
    expect(classifyIntent("official website login")).toBe("Navigational");
    expect(classifyIntent("what is technical seo")).toBe("Informational");
  });
});

describe("v2.0 /api/export/bundle", () => {
  it("returns a valid ZIP archive with expected deliverable entries", async () => {
    const req = new Request("http://localhost/api/export/bundle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain: "example.com", url: "https://example.com" }),
    });
    const res = await exportBundlePost(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.slice(0, 2).toString("utf8")).toBe("PK");
    const text = buf.toString("latin1");
    expect(text).toContain("01-audit-report.html");
    expect(text).toContain("02-cms-patch-plan.json");
    expect(text).toContain("03-schema-jsonld.json");
    expect(text).toContain("04-strategy-backlog.csv");
    expect(text).toContain("05-executive-visibility-deck.pptx");
  });
});
