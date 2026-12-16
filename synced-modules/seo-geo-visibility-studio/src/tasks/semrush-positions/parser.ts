import { POSITIONS_HEADER_ALIASES } from './config';
import {
  detectHeaderRow,
  parseCleanNumber,
  readWorkbookMatrix,
} from '../shared/workbookParser';

export interface RawPositionRow {
  keyword: string;
  ranking: number;
  previousRanking: number | null;
  volume: number | null;
  keywordDifficulty: number | null;
  cpc: number | null;
  url: string;
  positionType: string;
}

export interface PositionsParseResult {
  rows: RawPositionRow[];
  warnings: string[];
  detectedColumns: Record<string, string>;
}

function parseCleanCurrency(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/[$,%\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseSemrushPositions(buffer: Buffer, filename: string): PositionsParseResult {
  const warnings: string[] = [];
  const matrix = readWorkbookMatrix(buffer, filename);

  const { headerRowIdx, detectedColumns: cols } = detectHeaderRow(
    matrix,
    POSITIONS_HEADER_ALIASES,
    ['keyword', 'position']
  );

  const keywordCol = cols.keyword;
  const positionCol = cols.position;
  if (headerRowIdx === -1 || keywordCol === undefined || positionCol === undefined) {
    throw new Error(
      'Invalid file format: Missing required Semrush Organic Positions columns ("Keyword" and "Position").'
    );
  }

  const detectedColumns: Record<string, string> = {};
  for (const [k, v] of Object.entries(cols)) {
    detectedColumns[k] = String(v);
  }

  const previousPositionCol = cols.previousPosition;
  const searchVolumeCol = cols.searchVolume;
  const keywordDifficultyCol = cols.keywordDifficulty;
  const cpcCol = cols.cpc;
  const urlCol = cols.url;
  const positionTypeCol = cols.positionType;

  if (searchVolumeCol === undefined) {
    warnings.push('Column "Search Volume" was not found; volume fields will remain blank.');
  }
  if (keywordDifficultyCol === undefined) {
    warnings.push('Column "Keyword Difficulty" was not found; difficulty fields will remain blank.');
  }
  if (cpcCol === undefined) {
    warnings.push('Column "CPC" was not found; CPC fields will remain blank.');
  }

  const rows: RawPositionRow[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line) continue;
    const keyword = String(line[keywordCol] ?? '').trim();
    const ranking = parseCleanNumber(line[positionCol]);
    if (!keyword || ranking === null || ranking <= 0) continue;

    rows.push({
      keyword,
      ranking,
      previousRanking:
        previousPositionCol !== undefined ? parseCleanNumber(line[previousPositionCol]) : null,
      volume: searchVolumeCol !== undefined ? parseCleanNumber(line[searchVolumeCol]) : null,
      keywordDifficulty:
        keywordDifficultyCol !== undefined ? parseCleanNumber(line[keywordDifficultyCol]) : null,
      cpc: cpcCol !== undefined ? parseCleanCurrency(line[cpcCol]) : null,
      url: urlCol !== undefined ? String(line[urlCol] ?? '').trim() : '',
      positionType:
        positionTypeCol !== undefined ? String(line[positionTypeCol] ?? '').trim() : '',
    });
  }

  return { rows, warnings, detectedColumns };
}
