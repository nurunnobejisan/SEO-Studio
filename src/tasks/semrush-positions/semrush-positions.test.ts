import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  buildSemrushPositionsFilename,
  convertSemrushPositionsToFinalFile,
} from "@/tasks/semrush-positions";
import { parseSemrushPositionsText } from "@/tasks/semrush-positions/parser";
import { SEMURUSH_POSITIONS_OUTPUT_COLUMNS, transformSemrushPositions } from "@/tasks/semrush-positions/transformer";
import { writeSemrushPositionsWorkbook } from "@/tasks/semrush-positions/writer";

const RAW_EXPORT_TEXT = [
  "Keyword,Position,Previous position,Search Volume,Keyword Difficulty,CPC,URL,Traffic,Traffic (%),Traffic Cost,Competition,Number of Results,Trends,Timestamp,SERP Features by Keyword,Keyword Intents,Position Type",
  '"rooftop bar denver hotel",2,5,1250,18,4.25,"https://www.rooftopdenver.com/rooftop-bar?SEO_id=abc123",42,3.2,178,41,98,,,',
  '"denver hotel ballroom events",8,12,640,34,6.1,"https://www.rooftopdenver.com/ballroom?SEO_id=def456",12,1.4,73,33,55,,,',
  '"denver hotel ballroom events",8,12,640,34,6.1,"https://www.rooftopdenver.com/ballroom?SEO_id=def456",12,1.4,73,33,55,,,',
].join("\n");

describe("semrush-positions converter", () => {
  it("converts a raw Semrush Organic Positions export to the final 6-column client file", () => {
    const parsed = parseSemrushPositionsText("export.csv", RAW_EXPORT_TEXT);
    const transform = transformSemrushPositions({
      headers: parsed.headers,
      rows: parsed.rows,
    });

    expect(transform.columns).toEqual([
      "Keyword",
      "Position",
      "Search Volume",
      "Keyword Difficulty",
      "CPC",
      "URL",
    ]);
    expect(transform.unmappedColumns).toEqual([]);
  });

  it("keeps every row in original order with the row count unchanged", () => {
    const parsed = parseSemrushPositionsText("export.csv", RAW_EXPORT_TEXT);
    const transform = transformSemrushPositions({ headers: parsed.headers, rows: parsed.rows });

    expect(transform.rows).toHaveLength(3);
    expect(transform.rows.map((row) => row.Keyword)).toEqual([
      "rooftop bar denver hotel",
      "denver hotel ballroom events",
      "denver hotel ballroom events",
    ]);
  });

  it("preserves duplicate rows instead of de-duplicating", () => {
    const parsed = parseSemrushPositionsText("export.csv", RAW_EXPORT_TEXT);
    const transform = transformSemrushPositions({ headers: parsed.headers, rows: parsed.rows });

    const ballroomRows = transform.rows.filter((row) => row.Keyword === "denver hotel ballroom events");
    expect(ballroomRows).toHaveLength(2);
    expect(ballroomRows[0]?.URL).toBe("https://www.rooftopdenver.com/ballroom?SEO_id=def456");
  });

  it("writes a single-sheet workbook with the final columns and clickable URL hyperlinks", () => {
    const parsed = parseSemrushPositionsText("export.csv", RAW_EXPORT_TEXT);
    const transform = transformSemrushPositions({ headers: parsed.headers, rows: parsed.rows });

    const result = writeSemrushPositionsWorkbook({
      columns: transform.columns,
      rows: transform.rows,
    });

    expect(result.base64).toBeTruthy();
    const workbook = XLSX.read(result.buffer, { type: "array" });
    expect(workbook.SheetNames).toEqual(["Sheet1"]);
    const sheet = workbook.Sheets["Sheet1"];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "" });
    expect(matrix[0]).toEqual([
      "Keyword",
      "Position",
      "Search Volume",
      "Keyword Difficulty",
      "CPC",
      "URL",
    ]);
    expect(matrix).toHaveLength(4); // header + 3 data rows
    const urlCell = sheet[XLSX.utils.encode_cell({ r: 1, c: 5 })];
    expect(String((urlCell as { h?: string } | undefined)?.h ?? "")).toMatch(/SEO_id=/);
  });

  it("builds property-based filenames that keep the ' - ' separators", () => {
    expect(buildSemrushPositionsFilename("Hilton Garden Inn - Chicagoland - Warrenville")).toBe(
      "Hilton Garden Inn - Chicagoland - Warrenville - Organic Positions.xlsx",
    );
    expect(buildSemrushPositionsFilename("Grand Hotel Palm Beach")).toBe(
      "Grand Hotel Palm Beach - Organic Positions.xlsx",
    );
  });

  it("blocks conversion when no property is selected", () => {
    const result = convertSemrushPositionsToFinalFile({ fileName: "export.csv", text: RAW_EXPORT_TEXT });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("No property selected");
    }
  });

  it("rejects files missing the required Keyword, Position or URL columns", () => {
    const result = convertSemrushPositionsToFinalFile({
      propertyName: "Hilton Garden Inn - Chicagoland - Warrenville",
      fileName: "not-semrush.csv",
      text: "Foo,Bar\n1,2\n",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Missing required column");
    }
  });
});
