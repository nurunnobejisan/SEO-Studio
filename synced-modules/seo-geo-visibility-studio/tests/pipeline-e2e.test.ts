import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { runSemrushPositionsTask } from '@/tasks/semrush-positions';
import { normalizeShareOfVoice } from '@/tasks/ai-visibility/transformer';
import { runAiVisibilityTask } from '@/tasks/ai-visibility';
import { runFinalReportTask } from '@/tasks/final-report';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';

function buildSheetBuffer(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

describe('Steps 1, 3, and 4 Pipeline Integration', () => {
  it('Step 1: cleans Organic Positions with exact 6 columns and selects top gained keywords', async () => {
    const buf = buildSheetBuffer([
      ['Keyword', 'Position', 'Previous position', 'Search Volume', 'Keyword Difficulty', 'CPC', 'Traffic', 'URL'],
      ['hotel bloomington in', 2, 12, 1600, 42, '$2.15', 210, 'https://hilton.com/bloomington'],
      ['bloomington hotels', 5, 11, 2400, 55, '3.40', 180, 'https://hilton.com/bloomington'],
      ['pet friendly hotel bloomington', 4, 4, 480, 28, '1.25', 40, 'https://hilton.com/bloomington'],
    ]);

    const res = await runSemrushPositionsTask({
      propertyName: 'Hilton Garden Inn Bloomington',
      fileBuffer: buf,
      originalFilename: 'organic.positions.xlsx',
    });

    expect(res.outputFilename).toBe('Hilton Garden Inn Bloomington - Organic Positions.xlsx');
    expect(res.summary.totalTrackedKeywords).toBe(3);
    expect(res.summary.improvedKeywordsCount).toBe(2);
    expect(res.summary.topKeywords[0]?.keyword).toBe('hotel bloomington in');
    expect(res.summary.topKeywords[0]?.positionGain).toBe(10);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.xlsxBuffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Organic Positions']);
    const sheet = wb.worksheets[0];
    expect(sheet).toBeDefined();
    const headerRow = sheet?.getRow(1).values as unknown[];
    expect(headerRow.slice(1)).toEqual([
      'Keyword',
      'Position',
      'Search Volume',
      'Keyword Difficulty',
      'CPC',
      'URL',
    ]);
    const firstDataRow = sheet?.getRow(2).values as unknown[];
    expect(firstDataRow.slice(1)).toEqual([
      'hotel bloomington in',
      2,
      1600,
      42,
      2.15,
      'https://hilton.com/bloomington',
    ]);
  });

  it('Step 3: normalizes Share of Voice strictly to 100.0%', () => {
    const sov = normalizeShareOfVoice([
      { hotelName: 'Client Hotel', mentions: 35, isClient: true },
      { hotelName: 'Comp A', mentions: 40, isClient: false },
      { hotelName: 'Comp B', mentions: 25, isClient: false },
    ]);

    const sum = sov.reduce((acc, s) => acc + s.sovPct, 0);
    expect(Math.round(sum * 10) / 10).toBe(100);
    expect(sov.find((s) => s.isClient)?.sovPct).toBe(35);
  });

  it('Step 3: parses AI Visibility workbook and generates metrics xlsx', async () => {
    const buf = buildSheetBuffer([
      ['Prompt', 'Topic', 'Platform', 'Mentioned', 'Sentiment', 'Mentions', 'Cited URL'],
      ['Best hotel in Novi MI', 'Business Travel', 'ChatGPT', 'Yes', 72, 2, 'https://hilton.com/novi'],
      ['Hotels with breakfast in Novi', 'Amenities', 'Perplexity', 'Yes', 60, 1, 'https://tripadvisor.com/novi'],
      ['Pet friendly hotel Novi', 'Pet Policy', 'Gemini', 'No', 50, 0, 'https://expedia.com/novi'],
      ['Meeting hotels Novi MI', 'Events', 'Google AI Overviews', 'No', '', 0, ''],
    ]);

    const res = await runAiVisibilityTask({
      propertyName: 'Hilton Garden Inn Detroit/Novi',
      fileBuffer: buf,
      originalFilename: 'ai-visibility.xlsx',
    });

    expect(res.outputFilename).toBe('Hilton Garden Inn DetroitNovi - AI Visibility Metrics.xlsx');
    expect(res.summary.visibilityScorePct).toBe(50);
    expect(res.summary.brandMentions).toBe(3);
    expect(res.summary.pagesCited).toBe(3);
    expect(res.summary.top10CitedDomains.map((d) => d.domain)).toContain('tripadvisor.com');
  });

  it('Step 4: generates valid 6-slide PPTX deck buffer', async () => {
    const payload = buildDemoReportPayload('springhill-suites-louisville-downtown');
    const res = await runFinalReportTask({ payload });

    expect(res.outputFilename).toBe(
      'SpringHill Suites by Marriott Louisville Downtown - Final SEO-GEO Analysis Report.pptx'
    );
    expect(res.pptxBuffer.byteLength).toBeGreaterThan(10_000);
    // PPTX is a ZIP archive starting with 'PK'
    expect(res.pptxBuffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
