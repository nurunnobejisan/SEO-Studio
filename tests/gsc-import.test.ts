import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseGscPerformanceCsv } from "../src/components/pages/SearchConsoleClient";

function read(rel: string) {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

describe("Search Console CSV import", () => {
  it("parses standard GSC performance CSV and normalizes CTR", () => {
    const csv = [
      "Top queries,Clicks,Impressions,CTR,Position",
      "seo audit,10,100,10%,3.5",
      "geo readiness,5,50,0.2,7.1",
    ].join("\n");

    const { rows, errors } = parseGscPerformanceCsv(csv);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      query: "seo audit",
      clicks: 10,
      impressions: 100,
      position: 3.5,
    });
    expect(rows[0].ctr).toBeCloseTo(0.1, 5);
    expect(rows[1].ctr).toBeCloseTo(0.2, 5);
  });

  it("rejects invalid CSV without valid rows", () => {
    const csv = "Query,Clicks,Impressions,CTR,Position\n,not-a-number,100,10%,2";
    const { rows, errors } = parseGscPerformanceCsv(csv);
    expect(rows).toHaveLength(0);
    expect(errors.length).toBeGreaterThan(0);
  });

  it("Search Console client labels imported data and supports CSV import", () => {
    const source = read("src/components/pages/SearchConsoleClient.tsx");
    expect(source).toContain("Import");
    expect(source).toContain("Imported CSV");
    expect(source).toContain("ProvenanceBadge");
    expect(source).toContain("parseGscPerformanceCsv");
    expect(source).not.toContain("Google Search Console is not connected");
  });
});
