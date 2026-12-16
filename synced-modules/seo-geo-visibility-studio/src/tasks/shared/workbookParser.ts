import * as XLSX from 'xlsx';

/**
 * Normalizes a header cell for tolerant column matching across Semrush and AI exports.
 */
export function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .replace(/^\uFEFF/, '') // Excel/CSV exports sometimes keep a UTF-8 BOM on the first header
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

const MS_PER_DAY = 86_400_000;

/** Builds a YYYY-MM-DD string only when year/month/day form a real calendar date. */
export function toIsoDateString(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

const ISO_DATE_RE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/;
const DMY_DATE_RE = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/;

/**
 * Parses Excel serial dates or string dates into YYYY-MM-DD.
 * Accepts ISO timestamps plus European day-first exports ("15/01/2024", "15.01.2024"),
 * which `new Date()` otherwise rejects or silently month-swaps. Returns the original
 * trimmed text when the value cannot be read as a date, and null when empty.
 */
export function parseExcelDate(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return toIsoDateString(val.getUTCFullYear(), val.getUTCMonth() + 1, val.getUTCDate());
  }
  if (typeof val === 'number') {
    if (val > 20000 && val < 90000) {
      const utcDays = Math.floor(val - 25569);
      const date = new Date(utcDays * MS_PER_DAY);
      return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
    }
    return String(val);
  }

  const str = String(val).trim();
  if (!str) return null;

  const isoMatch = str.match(ISO_DATE_RE);
  if (isoMatch) {
    return (
      toIsoDateString(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])) ??
      str
    );
  }

  const dmyMatch = str.match(DMY_DATE_RE);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[3]);
    const year = Number(dmyMatch[4]);
    const separator = dmyMatch[2];

    // Day-first when unambiguous (day > 12) or when a dot separator is used (European style).
    if (first > 12 || (separator === '.' && second <= 12)) {
      return toIsoDateString(year, second, first) ?? str;
    }
    if (second > 12) {
      return toIsoDateString(year, first, second) ?? str;
    }
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    // Date-only strings parse as local midnight, so read local fields to avoid
    // shifting a day on servers east or west of UTC.
    return (
      toIsoDateString(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate()) ?? str
    );
  }
  return str;
}

/**
 * Parses numeric values from numbers or formatted strings (commas, %, spaces).
 */
export function parseCleanNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/[,%\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Reads the first worksheet of an XLSX or CSV buffer into a 2D matrix.
 */
export function readWorkbookMatrix(buffer: Buffer, filename: string): unknown[][] {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Uploaded workbook contains no worksheets.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${firstSheetName}" could not be read.`);
  }
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (matrix.length < 2) {
    throw new Error(`File "${filename}" does not contain enough rows.`);
  }
  return matrix;
}

/**
 * Locates the header row within the first 5 rows given required alias groups.
 */
export function detectHeaderRow(
  matrix: unknown[][],
  aliases: Record<string, string[]>,
  requiredKeys: string[]
): { headerRowIdx: number; detectedColumns: Record<string, number> } {
  for (let i = 0; i < Math.min(5, matrix.length); i++) {
    const rawRow = matrix[i];
    if (!rawRow) continue;
    const row = rawRow.map(normalizeHeader);
    const hasAllRequired = requiredKeys.every((reqKey) => {
      const candidates = aliases[reqKey] ?? [];
      return row.some((cell) => candidates.includes(cell));
    });

    if (hasAllRequired) {
      const detectedColumns: Record<string, number> = {};
      row.forEach((cell, colIdx) => {
        for (const [key, keyAliases] of Object.entries(aliases)) {
          if (keyAliases.includes(cell) && !(key in detectedColumns)) {
            detectedColumns[key] = colIdx;
          }
        }
      });
      return { headerRowIdx: i, detectedColumns };
    }
  }

  return { headerRowIdx: -1, detectedColumns: {} };
}
