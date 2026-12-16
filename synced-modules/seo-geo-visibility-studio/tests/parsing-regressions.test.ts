import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { normalizeHeader, parseExcelDate } from '@/tasks/shared/workbookParser';
import { buildDeliverableFilename, sanitizePropertyName } from '@/tasks/shared/filename';
import { buildAttachmentContentDisposition } from '@/lib/downloadHeaders';
import { checkStaticBrandSafety } from '@/tasks/semrush-refdomains/crawler';
import { parseAiVisibilityWorkbook } from '@/tasks/ai-visibility/parser';
import { parseAiVisibilityText } from '@/tasks/ai-visibility/textParser';
import { matchesPropertyName } from '@/lib/property-name-match';

function buildXlsxBuffer(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

describe('Workbook parsing regressions', () => {
  it('strips a UTF-8 BOM from the first header cell', () => {
    expect(normalizeHeader('\uFEFFDomain ascore')).toBe('domain ascore');
  });

  it('parses Excel serial, ISO timestamp, and European day-first dates', () => {
    expect(parseExcelDate(45658)).toBe('2025-01-01');
    expect(parseExcelDate('2024-03-15T12:30:00Z')).toBe('2024-03-15');
    expect(parseExcelDate('31/12/2024')).toBe('2024-12-31');
    expect(parseExcelDate('15.01.2024')).toBe('2024-01-15');
    expect(parseExcelDate('05/06/2024')).toBe('2024-05-06');
  });

  it('keeps unreadable date text and empty values safe', () => {
    expect(parseExcelDate('Not a date')).toBe('Not a date');
    expect(parseExcelDate('31/02/2024')).toBe('31/02/2024');
    expect(parseExcelDate(null)).toBeNull();
    expect(parseExcelDate('   ')).toBeNull();
  });
});

describe('Brand-safety keyword matching regressions', () => {
  it('does not block legitimate domains that merely contain "crack"', () => {
    expect(checkStaticBrandSafety('crackle.com')).toBeNull();
    expect(checkStaticBrandSafety('crackerbarrel.com')).toBeNull();
    expect(checkStaticBrandSafety('crackdownpodcast.com')).toBeNull();
  });

  it('still blocks stand-alone and hyphenated crack keywords', () => {
    expect(checkStaticBrandSafety('crack-games.com')).toMatch(/brand-safety keyword/i);
    expect(checkStaticBrandSafety('cracked-games.example')).toMatch(/brand-safety keyword/i);
    expect(checkStaticBrandSafety('casino-royale.com')).toMatch(/brand-safety keyword/i);
  });
});

describe('Client property matching regressions', () => {
  it('ignores generic hotel words when matching competitor names', () => {
    expect(matchesPropertyName('The Grand Budapest Hotel', 'The Grand Budapest Hotel')).toBe(true);
    expect(matchesPropertyName('The Langham', 'The Grand Budapest Hotel')).toBe(false);
    expect(matchesPropertyName('Corinthia Hotel', 'The Grand Budapest Hotel')).toBe(false);
    expect(matchesPropertyName('Courtyard Bloomington', 'Hilton Garden Inn Bloomington')).toBe(false);
    expect(matchesPropertyName('Hilton Garden Inn Bloomington', 'Hilton Garden Inn Bloomington')).toBe(true);
  });

  it('flags the client row without matching unrelated competitors in an uploaded sheet', () => {
    const buffer = buildXlsxBuffer([
      ['Competitor', 'Mentions'],
      ['The Grand Budapest Hotel', 42],
      ['The Langham', 33],
      ['Corinthia Hotel', 25],
    ]);

    const parsed = parseAiVisibilityWorkbook(
      buffer,
      'sov.xlsx',
      'The Grand Budapest Hotel'
    );
    const clientRows = parsed.competitorMentions.filter((row) => row.isClient);
    expect(clientRows.map((row) => row.hotelName)).toEqual(['The Grand Budapest Hotel']);
  });

  it('does not mark every competitor as the client when no property name is given', () => {
    const buffer = buildXlsxBuffer([
      ['Competitor', 'Mentions'],
      ['The Langham', 33],
      ['Corinthia Hotel', 25],
    ]);

    const parsed = parseAiVisibilityWorkbook(buffer, 'sov.xlsx', '');
    expect(parsed.competitorMentions.every((row) => !row.isClient)).toBe(true);
  });
});

describe('Cited-domain extraction regressions', () => {
  it('keeps multi-part ccTLDs like co.uk instead of truncating them', () => {
    const { partial } = parseAiVisibilityText(
      `Top Cited Domains
telegraph.co.uk 12
booking.com 9
theguardian.com 4`,
      'The Langham London'
    );

    expect(partial.top10CitedDomains?.map((d) => d.domain)).toEqual([
      'telegraph.co.uk',
      'booking.com',
      'theguardian.com',
    ]);
  });
});

describe('Filename and download header regressions', () => {
  it('removes Windows-hostile trailing dots and reserved device names', () => {
    expect(sanitizePropertyName('Hilton Garden Inn.', 'Referring Domains')).toBe(
      'Hilton Garden Inn'
    );
    expect(buildDeliverableFilename('CON', 'AI Visibility Metrics')).toBe(
      'CON Property - AI Visibility Metrics.xlsx'
    );
    expect(sanitizePropertyName('???', 'Report')).toBe('Property');
    expect(() => sanitizePropertyName('   ', 'Report')).toThrow(/required/i);
  });

  it('encodes non-ASCII download filenames with an ASCII fallback', () => {
    const header = buildAttachmentContentDisposition('Hôtel Café - Final SEO-GEO Report.pptx');
    expect(header.startsWith('attachment; filename="')).toBe(true);
    expect(header).toContain("filename*=UTF-8''H%C3%B4tel%20Caf%C3%A9");
    expect(/[^\x20-\x7E]/.test(header.slice(0, header.indexOf('filename*')))).toBe(false);
  });
});
