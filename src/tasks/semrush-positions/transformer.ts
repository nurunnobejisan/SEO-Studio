/**
 * Config-driven transformer for raw Semrush Organic Positions exports.
 *
 * Keeps only the final client-facing columns, in order, and leaves missing
 * expected columns blank (with a warning surfaced by the parser). Every row is
 * preserved in the original order — no filtering, no de-duplication.
 */

import { SEMURUSH_POSITIONS_INPUT_COLUMNS, normalizeHeader } from "./parser";

/** Final client-facing columns for the cleaned Organic Positions export. */
export const SEMURUSH_POSITIONS_OUTPUT_COLUMNS = [
  "Keyword",
  "Position",
  "Search Volume",
  "Keyword Difficulty",
  "CPC",
  "URL",
] as const;

export interface SemrushPositionsTransformedRow {
  Keyword: string;
  Position: string;
  "Search Volume": string;
  "Keyword Difficulty": string;
  CPC: string;
  URL: string;
}

export interface SemrushPositionsTransformInput {
  headers: string[];
  rows: string[][];
}

export interface SemrushPositionsTransformResult {
  columns: string[];
  rows: SemrushPositionsTransformedRow[];
  /** Output columns that had no source column to map to (empty strings). */
  unmappedColumns: string[];
}

export function transformSemrushPositions(
  input: SemrushPositionsTransformInput,
  options?: { columns?: readonly string[] },
): SemrushPositionsTransformResult {
  const columns = [...(options?.columns ?? [...SEMURUSH_POSITIONS_OUTPUT_COLUMNS])];
  const normalizedInputHeaders = input.headers.map((header) => normalizeHeader(header));

  const sourceIndexFor = (column: string): number => {
    const idx = normalizedInputHeaders.findIndex(
      (header) => header === normalizeHeader(column),
    );
    return idx;
  };

  const sources: Record<string, number> = {};
  const unmappedColumns: string[] = [];
  for (const column of columns) {
    const idx = sourceIndexFor(column);
    if (idx === -1) {
      unmappedColumns.push(column);
      sources[column] = -1;
    } else {
      sources[column] = idx;
    }
  }

  const rows: SemrushPositionsTransformedRow[] = input.rows.map((rawRow) => {
    const row: SemrushPositionsTransformedRow = {
      Keyword: "",
      Position: "",
      "Search Volume": "",
      "Keyword Difficulty": "",
      CPC: "",
      URL: "",
    };
    const valueAt = (idx: number) => (idx >= 0 && idx < rawRow.length ? rawRow[idx] ?? "" : "");
    row.Keyword = sources.Keyword >= 0 ? valueAt(sources.Keyword) : "";
    row.Position = sources.Position >= 0 ? valueAt(sources.Position) : "";
    row["Search Volume"] = sources["Search Volume"] >= 0 ? valueAt(sources["Search Volume"]) : "";
    row["Keyword Difficulty"] = sources["Keyword Difficulty"] >= 0 ? valueAt(sources["Keyword Difficulty"]) : "";
    row.CPC = sources.CPC >= 0 ? valueAt(sources.CPC) : "";
    row.URL = sources.URL >= 0 ? valueAt(sources.URL) : "";
    return row;
  });

  return { columns, rows, unmappedColumns };
}
