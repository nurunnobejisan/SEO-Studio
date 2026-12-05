import * as XLSX from "xlsx";
import type { ReferringDomainRow } from "./types";

const REQUIRED_HEADERS = ["domain ascore", "domain"] as const;

function normHeader(value: unknown): string {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Excel serial dates can appear as numbers; caller handles date columns separately.
    return String(value);
  }
  return String(value).trim();
}

function parseInteger(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  const raw = String(value ?? "").trim().replace(/,/g, "");
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function parseDateText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    // Excel serial date (days since 1899-12-30)
    const d = XLSX.SSF.parse_date_code(value);
    if (d && d.y && d.m && d.d) {
      const mm = String(d.m).padStart(2, "0");
      const dd = String(d.d).padStart(2, "0");
      return `${d.y}-${mm}-${dd}`;
    }
  }
  const raw = String(value).trim();
  if (!raw) return "";
  // ISO / YYYY-MM-DD
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  // M/D/YYYY or MM/DD/YYYY
  const us = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return raw;
}

function normalizeDomain(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

export interface ParsedReferringDomainsFile {
  fileName: string;
  rows: ReferringDomainRow[];
  warnings: string[];
}

function findHeaderRow(matrix: unknown[][]): { index: number; columns: Map<string, number> } | null {
  for (let i = 0; i < Math.min(matrix.length, 10); i++) {
    const row = matrix[i] ?? [];
    const columns = new Map<string, number>();
    row.forEach((cell, idx) => {
      const h = normHeader(cell);
      if (h) columns.set(h, idx);
    });
    const hasRequired = REQUIRED_HEADERS.every((h) => columns.has(h));
    if (hasRequired) return { index: i, columns };
  }
  return null;
}

function getCell(row: unknown[], columns: Map<string, number>, name: string): unknown {
  const idx = columns.get(name);
  return idx === undefined ? undefined : row[idx];
}

export function parseReferringDomainsMatrix(
  fileName: string,
  matrix: unknown[][],
): ParsedReferringDomainsFile {
  const header = findHeaderRow(matrix);
  if (!header) {
    throw new Error(
      `Invalid file "${fileName}": missing required columns "Domain ascore" and "Domain".`,
    );
  }

  const rows: ReferringDomainRow[] = [];
  const warnings: string[] = [];
  for (let i = header.index + 1; i < matrix.length; i++) {
    const row = (matrix[i] ?? []) as unknown[];
    if (row.every((c) => String(c ?? "").trim() === "")) continue;
    const domain = normalizeDomain(getCell(row, header.columns, "domain"));
    if (!domain) continue;
    const ascoreRaw = getCell(row, header.columns, "domain ascore");
    const ascore = parseInteger(ascoreRaw);
    rows.push({
      "Domain ascore": ascore,
      Domain: domain,
      Backlinks: parseInteger(getCell(row, header.columns, "backlinks")),
      "IP Address": cellText(getCell(row, header.columns, "ip address")),
      Country: cellText(getCell(row, header.columns, "country")),
      "First seen": parseDateText(getCell(row, header.columns, "first seen")),
      "Last seen": parseDateText(getCell(row, header.columns, "last seen")),
    });
  }

  if (rows.length === 0) warnings.push(`No data rows found in "${fileName}".`);
  return { fileName, rows, warnings };
}

export function parseReferringDomainsWorkbook(
  fileName: string,
  bytes: ArrayBuffer,
): ParsedReferringDomainsFile {
  const workbook = XLSX.read(new Uint8Array(bytes), { type: "array", cellDates: true });
  const first = workbook.SheetNames[0];
  if (!first) throw new Error(`Invalid file "${fileName}": workbook has no sheets.`);
  const sheet = workbook.Sheets[first];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false });
  return parseReferringDomainsMatrix(fileName, matrix as unknown[][]);
}

export function parseReferringDomainsFile(
  fileName: string,
  bytes: ArrayBuffer,
): ParsedReferringDomainsFile {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    return parseReferringDomainsWorkbook(fileName, bytes);
  }
  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt")) {
    const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    // simple CSV/TSV parse via XLSX for robustness
    const workbook = XLSX.read(text, { type: "string", raw: false });
    const first = workbook.SheetNames[0];
    if (!first) throw new Error(`Invalid file "${fileName}": no data found.`);
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[first], { header: 1, defval: "", raw: false });
    return parseReferringDomainsMatrix(fileName, matrix as unknown[][]);
  }
  throw new Error(`Unsupported file type "${fileName}". Upload a CSV or XLSX Semrush Referring Domains export.`);
}
