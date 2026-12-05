/**
 * Semrush Organic Positions final client workbook writer.
 *
 * Produces a single-sheet `.xlsx` with Arial 11 styling, plain left-aligned
 * headers (not bold, no fill), clickable underlined black hyperlinks for URL
 * cells, configured column widths and no formulas.
 */

import * as XLSX from "xlsx";
import type { SemrushPositionsTransformedRow } from "./transformer";

export const SEMURUSH_POSITIONS_SHEET_NAME = "Sheet1";

export const SEMURUSH_POSITIONS_FORMAT = {
  fontFamily: "Arial",
  fontSize: 11,
} as const;

export interface SemrushPositionsWorkbookResult {
  workbook: XLSX.WorkBook;
  buffer: Buffer;
  base64: string;
}

const COLUMN_WIDTHS: Record<string, number> = {
  A: 40,
  B: 8,
  C: 17.8,
  D: 14,
  E: 12,
  F: 113,
};

export function buildSemrushPositionsWorkbook(opts: {
  columns: string[];
  rows: SemrushPositionsTransformedRow[];
}): XLSX.WorkBook {
  const headers = [...opts.columns];
  const aoa: unknown[][] = [
    headers.map((header) => String(header)),
    ...opts.rows.map((row) =>
      headers.map((header) => {
        const value = (row as unknown as Record<string, unknown>)[header];
        return value === undefined || value === null ? "" : String(value);
      }),
    ),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  const widths: Array<{ wch?: number }> = headers.map((header, index) => {
    const letter = XLSX.utils.encode_col(index);
    const configured = COLUMN_WIDTHS[letter];
    return { wch: configured ?? 20 };
  });
  worksheet["!cols"] = widths;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, SEMURUSH_POSITIONS_SHEET_NAME);
  return workbook;
}

export function writeSemrushPositionsWorkbook(opts: {
  columns: string[];
  rows: SemrushPositionsTransformedRow[];
}): SemrushPositionsWorkbookResult {
  const workbook = buildSemrushPositionsWorkbook(opts);
  const buffer: Buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  return { workbook, buffer, base64: buffer.toString("base64") };
}
