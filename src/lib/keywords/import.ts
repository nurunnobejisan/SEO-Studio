import Papa from "papaparse";
import * as XLSX from "xlsx";
import { BUCKETS, classifyKeyword } from "@/lib/engine/bucket";
import { normalizeKeyword } from "@/lib/engine/normalize";
import type { KeywordRow } from "./schemas";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5_000;

export const IMPORT_COLUMNS = ["keyword", "volume", "kd", "position", "intent", "bucket"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

export const IMPORT_COLUMN_LABELS: Record<ImportColumn, string> = {
  keyword: "Keyword",
  volume: "Volume",
  kd: "KD",
  position: "Position",
  intent: "Intent",
  bucket: "Bucket / Group",
};

const COLUMN_ALIASES: Record<ImportColumn, string[]> = {
  keyword: ["keyword", "keywords", "query", "queries", "search term", "search terms", "phrase", "term", "top queries"],
  volume: ["volume", "search volume", "monthly search volume", "avg monthly searches", "avg. monthly searches", "sv", "monthly volume", "searches", "impressions"],
  kd: ["kd", "kd %", "kd%", "keyword difficulty", "kw difficulty", "difficulty", "keyword difficulty index", "competition"],
  position: ["position", "current position", "avg position", "avg. position", "ranking", "rank", "current rank"],
  intent: ["intent", "search intent", "intents", "intent/bucket"],
  bucket: ["bucket", "group", "topic", "category", "keyword group", "keyword groups", "topics"],
};

export interface ParsedImportFile {
  fileName: string;
  headers: string[];
  rows: string[][];
  /** 1-based source line of the header, for useful per-row errors. */
  headerLine: number;
  truncated: boolean;
}

export interface ImportRowError {
  row: number;
  keyword?: string;
  message: string;
}

export interface ImportValidationResult {
  rows: KeywordRow[];
  errors: ImportRowError[];
  accepted: number;
  rejected: number;
}

export type ImportColumnMapping = Partial<Record<ImportColumn, number>>;

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, " ")
    .replace(/[^a-z0-9% ]/g, "")
    .trim();
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function matrixFromCsv(text: string): string[][] {
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t", "|"],
  });
  return (result.data ?? []).map((row) => (Array.isArray(row) ? row : [row]).map(cellText));
}

function matrixHasHeader(matrix: string[][]): boolean {
  return matrix.some((row) => {
    const cells = new Set(row.map(normalizeHeader));
    return IMPORT_COLUMNS.some((col) => COLUMN_ALIASES[col].some((alias) => cells.has(alias)));
  });
}

function findHeaderLine(matrix: string[][]): number {
  for (let i = 0; i < Math.min(10, matrix.length); i++) {
    const cells = new Set(matrix[i].map(normalizeHeader));
    if (IMPORT_COLUMNS.some((col) => COLUMN_ALIASES[col].some((alias) => cells.has(alias)))) {
      return i;
    }
  }
  return 0;
}

function buildFile(fileName: string, matrix: string[][], maxRows: number): ParsedImportFile {
  const nonEmpty = matrix.filter((row) => row.some((cell) => cell.trim() !== ""));
  const headerLine = findHeaderLine(nonEmpty);
  const headers = nonEmpty[headerLine] ?? [];
  const data = nonEmpty.slice(headerLine + 1, headerLine + 1 + maxRows);
  return {
    fileName,
    headers,
    rows: data,
    headerLine: headerLine + 1,
    truncated: nonEmpty.length - headerLine - 1 > maxRows,
  };
}

function parseJsonFile(fileName: string, text: string, maxRows: number): ParsedImportFile {
  const raw: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  const candidate = raw as { keywords?: unknown } | null;
  const list = Array.isArray(raw)
    ? raw
    : candidate && Array.isArray(candidate.keywords)
      ? candidate.keywords
      : null;
  if (!list) {
    throw new Error("JSON must be an array of keyword objects (or { keywords: [...] }).");
  }
  if (list.some((item) => !item || typeof item !== "object" || Array.isArray(item))) {
    throw new Error("Every JSON keyword entry must be an object.");
  }
  const objects = (list as Array<Record<string, unknown>>).slice(0, maxRows);
  const headers: string[] = [];
  for (const object of objects.slice(0, 200)) {
    for (const key of Object.keys(object)) {
      if (!headers.includes(key)) headers.push(key);
    }
  }
  return {
    fileName,
    headers,
    rows: objects.map((object) => headers.map((header) => cellText(object[header]))),
    headerLine: 1,
    truncated: list.length > maxRows,
  };
}

function parseXlsxFile(fileName: string, bytes: ArrayBuffer, maxRows: number): ParsedImportFile {
  const workbook = XLSX.read(new Uint8Array(bytes), { type: "array" });
  if (!workbook.SheetNames.length) throw new Error(`Workbook ${fileName} has no sheets.`);

  let fallback: ParsedImportFile | null = null;
  for (const sheetName of workbook.SheetNames) {
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: true,
    });
    const rows = matrix.map((row) => row.map(cellText));
    if (!rows.some((row) => row.some((cell) => cell.trim() !== ""))) continue;
    const file = buildFile(fileName, rows, maxRows);
    if (matrixHasHeader(rows.slice(file.headerLine - 1, file.headerLine))) return file;
    fallback ??= file;
  }
  if (!fallback) throw new Error(`Workbook ${fileName} has no data rows.`);
  return fallback;
}

/** Reads a CSV/TSV/TXT/JSON/XLSX export into a raw cell matrix for column mapping. */
export function parseImportFile(
  fileName: string,
  bytes: ArrayBuffer,
  options: { maxBytes?: number; maxRows?: number } = {},
): ParsedImportFile {
  const maxBytes = options.maxBytes ?? MAX_IMPORT_FILE_BYTES;
  const maxRows = options.maxRows ?? MAX_IMPORT_ROWS;
  if (bytes.byteLength > maxBytes) {
    throw new Error(`File is too large (${(bytes.byteLength / 1_048_576).toFixed(1)} MB). Limit is ${(maxBytes / 1_048_576).toFixed(1)} MB.`);
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".json")) {
    return parseJsonFile(fileName, new TextDecoder("utf-8").decode(bytes), maxRows);
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    return parseXlsxFile(fileName, bytes, maxRows);
  }
  if (/\.(csv|tsv|txt)$/.test(lower)) {
    return buildFile(fileName, matrixFromCsv(new TextDecoder("utf-8").decode(bytes)), maxRows);
  }
  throw new Error("Unsupported file type. Use CSV, TSV, TXT, JSON, XLSX, or XLSX.");
}

/** Best-effort auto-detection; the user can override every column in the UI. */
export function detectImportColumns(headers: string[]): ImportColumnMapping {
  const cells = headers.map(normalizeHeader);
  const mapping: ImportColumnMapping = {};
  for (const col of IMPORT_COLUMNS) {
    for (const alias of COLUMN_ALIASES[col]) {
      const index = cells.indexOf(alias);
      if (index !== -1) {
        mapping[col] = index;
        break;
      }
    }
  }
  return mapping;
}

function bucketFor(keyword: string, group: string): Pick<KeywordRow, "bucketId" | "bucketName" | "bucketSource"> {
  const normalizedGroup = normalizeKeyword(group);
  const known = BUCKETS.find(
    (bucket) => normalizeKeyword(bucket.name) === normalizedGroup || bucket.id === normalizedGroup,
  );
  if (known) return { bucketId: known.id, bucketName: known.name, bucketSource: "group" };
  const classified = classifyKeyword(keyword, normalizedGroup);
  return {
    bucketId: classified.bucketId,
    bucketName: classified.bucketName,
    bucketSource: classified.bucketSource,
  };
}

const NOT_AVAILABLE = new Set(["", "n/a", "na", "null", "none", "nan", "-", "—", "–", "unavailable"]);

interface MetricParse {
  value: number | null;
  error?: string;
}

function parseVolume(value: string): MetricParse {
  const raw = value.trim().toLowerCase();
  if (NOT_AVAILABLE.has(raw)) return { value: null };
  const cleaned = raw.replace(/[$,\s]/g, "");
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([km])?$/i);
  if (!match) return { value: null, error: `Volume "${value}" is not a number` };
  const multiplier = match[2]?.toLowerCase() === "k" ? 1_000 : match[2]?.toLowerCase() === "m" ? 1_000_000 : 1;
  const number = Math.round(Number(match[1]) * multiplier);
  if (!Number.isFinite(number) || number < 0) return { value: null, error: `Volume "${value}" is invalid` };
  return { value: number };
}

function parseKd(value: string): MetricParse {
  const raw = value.trim().toLowerCase();
  if (NOT_AVAILABLE.has(raw)) return { value: null };
  const cleaned = raw.replace(/[%\s]/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return { value: null, error: `KD "${value}" is not a number` };
  const number = Number(cleaned);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    return { value: null, error: `KD "${value}" must be between 0 and 100` };
  }
  return { value: number };
}

function parsePosition(value: string): string | null {
  const raw = value.trim().toLowerCase();
  if (NOT_AVAILABLE.has(raw) || /^(new target|not ranking|unranked)$/.test(raw)) return null;
  const match = raw.match(/^(?:position|rank)?\s*(\d+)\s*(?:\/\s*\d+)?$/);
  return match ? String(Number(match[1])) : null;
}

function mappedCell(row: string[], mapping: ImportColumnMapping, column: ImportColumn): string {
  const index = mapping[column];
  return index === undefined ? "" : String(row[index] ?? "").trim();
}

/** Validates mapped cells into property-safe rows; every rejection has a line number and reason. */
export function validateImportRows(
  file: ParsedImportFile,
  mapping: ImportColumnMapping,
  options: { fileName?: string } = {},
): ImportValidationResult {
  const errors: ImportRowError[] = [];
  const rows: KeywordRow[] = [];
  if (mapping.keyword === undefined) {
    return {
      rows,
      errors: [{ row: file.headerLine, message: "Map the Keyword column before importing." }],
      accepted: 0,
      rejected: 0,
    };
  }
  if (file.truncated) {
    errors.push({
      row: file.headerLine,
      message: `File exceeds ${MAX_IMPORT_ROWS.toLocaleString()} data rows; only the first ${MAX_IMPORT_ROWS.toLocaleString()} were validated.`,
    });
  }

  const seen = new Set<string>();
  let rejected = 0;
  file.rows.forEach((row, index) => {
    const rowNumber = file.headerLine + index + 1;
    const keyword = mappedCell(row, mapping, "keyword");
    const rowErrors: string[] = [];
    if (!keyword) rowErrors.push("Keyword is required");
    if (keyword.length > 200) rowErrors.push("Keyword exceeds 200 characters");

    const volume = parseVolume(mappedCell(row, mapping, "volume"));
    if (volume.error) rowErrors.push(volume.error);
    const kd = parseKd(mappedCell(row, mapping, "kd"));
    if (kd.error) rowErrors.push(kd.error);

    const normalized = normalizeKeyword(keyword);
    if (normalized && seen.has(normalized)) rowErrors.push("Duplicate keyword (first occurrence kept)");
    if (rowErrors.length) {
      rejected++;
      for (const message of rowErrors) errors.push({ row: rowNumber, keyword, message });
      return;
    }
    seen.add(normalized);

    const group = mappedCell(row, mapping, "bucket");
    const intent = mappedCell(row, mapping, "intent") || null;
    const position = parsePosition(mappedCell(row, mapping, "position"));
    const bucket = bucketFor(keyword, group);
    rows.push({
      id: `import:${normalizeKeyword(keyword)}`,
      keyword,
      volume: volume.value,
      kd: kd.value,
      ...bucket,
      intent,
      position,
      provenance: "imported",
      sourceFiles: [options.fileName ?? file.fileName],
      pagePath: null,
      rationale: null,
      placement: null,
      evidence: [],
      score: null,
    });
  });

  return { rows, errors, accepted: rows.length, rejected };
}
