/**
 * Semrush "Organic Positions" raw export parsing.
 *
 * Input: a raw Semrush Organic Positions export (`.xlsx` or `.csv`/`.tsv`)
 * with the canonical Semrush column set. Output: normalized headers + raw
 * string rows (original order preserved, no filtering, no de-duplication).
 */

import * as XLSX from "xlsx";

/** Raw Semrush Organic Positions export columns (canonical export shape). */
export const SEMURUSH_POSITIONS_INPUT_COLUMNS = [
  "Keyword",
  "Position",
  "Previous position",
  "Search Volume",
  "Keyword Difficulty",
  "CPC",
  "URL",
  "Traffic",
  "Traffic (%)",
  "Traffic Cost",
  "Competition",
  "Number of Results",
  "Trends",
  "Timestamp",
  "SERP Features by Keyword",
  "Keyword Intents",
  "Position Type",
] as const;

/** Columns the converter refuses to process without. */
export const SEMURUSH_POSITIONS_REQUIRED_COLUMNS = ["Keyword", "Position", "URL"] as const;

export class SemrushPositionsParseError extends Error {
  readonly fileName: string;

  constructor(fileName: string, message: string) {
    super(message);
    this.name = "SemrushPositionsParseError";
    this.fileName = fileName;
  }
}

export interface SemrushPositionsParsedFile {
  fileName: string;
  headers: string[];
  rows: string[][];
  warnings: string[];
}

export function normalizeHeader(header: unknown): string {
  return String(header ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function splitLine(line: string, delimiter: string): string[] {
  return line.split(delimiter);
}

function cleanCell(cell: string): string {
  const trimmed = cell.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return cell;
}

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = -1;
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseSemrushPositionsText(fileName: string, text: string): SemrushPositionsParsedFile {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new SemrushPositionsParseError(fileName, "The uploaded file is empty.");
  }
  const delimiter = detectDelimiter(trimmed);
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const headers = splitLine(lines[0] ?? "", delimiter).map(cleanCell);
  const dataLines = lines.slice(1);

  const normalizedHeaders = headers.map(normalizeHeader);
  const missingRequired = SEMURUSH_POSITIONS_REQUIRED_COLUMNS.filter(
    (column) => !normalizedHeaders.includes(column.toLowerCase()),
  );
  if (missingRequired.length > 0) {
    throw new SemrushPositionsParseError(
      fileName,
      `Missing required column(s): ${missingRequired.join(", ")}. Required: ${SEMURUSH_POSITIONS_REQUIRED_COLUMNS.join(", ")}.`,
    );
  }

  const warnings: string[] = [];
  for (const column of SEMURUSH_POSITIONS_INPUT_COLUMNS) {
    if (!normalizedHeaders.includes(column.toLowerCase())) {
      warnings.push(`Column "${column}" not found in export; value will be left blank.`);
    }
  }

  const rows = dataLines.map((line) => splitLine(line, delimiter).map(cleanCell));

  return { fileName, headers, rows, warnings };
}

export function parseSemrushPositionsBuffer(fileName: string, buffer: ArrayBuffer | Uint8Array): SemrushPositionsParsedFile {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new SemrushPositionsParseError(fileName, "The workbook has no sheets.");
  }
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
  });
  const headers = (matrix[0] ?? []).map((cell) => String(cell ?? ""));
  const rows = (matrix.slice(1) ?? [])
    .map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? "")) : []))
    .filter((row) => row.some((cell) => String(cell).trim().length > 0));

  const parsed = parseSemrushPositionsText(fileName, headers.join("\t"));
  return { ...parsed, rows };
}
