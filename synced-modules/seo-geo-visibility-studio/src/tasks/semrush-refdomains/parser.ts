import { REFDOMAIN_HEADER_ALIASES } from './config';
import {
  detectHeaderRow,
  parseCleanNumber,
  parseExcelDate,
  readWorkbookMatrix,
} from '../shared/workbookParser';

export interface RawRefDomainRow {
  domain: string;
  ascore: number | null;
  backlinks: number | null;
  firstSeen: string | null;
  lastSeen: string | null;
  lostDate: string | null;
  status: string;
  category: string;
}

export interface ParseResult {
  rows: RawRefDomainRow[];
  warnings: string[];
  detectedColumns: Record<string, string>;
}

export function cleanDomain(raw: string): string {
  const withoutProtocol = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '');
  const beforeSlash = withoutProtocol.split('/')[0] ?? '';
  const beforeQuery = beforeSlash.split('?')[0] ?? '';
  return beforeQuery.trim();
}

export function parseSemrushRefDomains(buffer: Buffer, filename: string): ParseResult {
  const warnings: string[] = [];
  const matrix = readWorkbookMatrix(buffer, filename);

  const aliasesRecord: Record<string, string[]> = { ...REFDOMAIN_HEADER_ALIASES };
  const { headerRowIdx, detectedColumns: cols } = detectHeaderRow(
    matrix,
    aliasesRecord,
    ['domain', 'ascore']
  );

  const domainCol = cols.domain;
  const ascoreCol = cols.ascore;
  if (headerRowIdx === -1 || domainCol === undefined || ascoreCol === undefined) {
    throw new Error(
      'Invalid file format: Missing required Semrush Referring Domains columns ("Domain" and "Domain ascore" / "Authority Score").'
    );
  }

  const detectedColumns: Record<string, string> = {};
  for (const [k, v] of Object.entries(cols)) {
    detectedColumns[k] = String(v);
  }

  const backlinksCol = cols.backlinks;
  const firstSeenCol = cols.firstSeen;
  const lastSeenCol = cols.lastSeen;
  const lostDateCol = cols.lostDate;
  const statusCol = cols.status;
  const categoryCol = cols.category;

  if (backlinksCol === undefined) {
    warnings.push('Column "Backlinks" was not found; backlink counts will be left blank.');
  }
  if (lastSeenCol === undefined && lostDateCol === undefined) {
    warnings.push(
      'Date columns ("Last seen" / "Lost") were not found; lost domain detection for the reporting window may be incomplete.'
    );
  }

  const rows: RawRefDomainRow[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line) continue;
    const rawDomain = String(line[domainCol] ?? '').trim();
    if (!rawDomain) continue;

    const domain = cleanDomain(rawDomain);
    if (!domain || !domain.includes('.')) continue;

    rows.push({
      domain,
      ascore: parseCleanNumber(line[ascoreCol]),
      backlinks: backlinksCol !== undefined ? parseCleanNumber(line[backlinksCol]) : null,
      firstSeen: firstSeenCol !== undefined ? parseExcelDate(line[firstSeenCol]) : null,
      lastSeen: lastSeenCol !== undefined ? parseExcelDate(line[lastSeenCol]) : null,
      lostDate: lostDateCol !== undefined ? parseExcelDate(line[lostDateCol]) : null,
      status: statusCol !== undefined ? String(line[statusCol] ?? '').trim() : '',
      category: categoryCol !== undefined ? String(line[categoryCol] ?? '').trim() : '',
    });
  }

  return { rows, warnings, detectedColumns };
}
