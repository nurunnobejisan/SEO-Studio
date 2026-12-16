import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { parseAiVisibilityText } from '@/tasks/ai-visibility/textParser';
import { mergeAiVisibilitySummaries } from '@/tasks/ai-visibility/merge';
import {
  rebuildAiVisibilityWorkbookFromSummary,
  runAiVisibilityFromExtractedText,
  runAiVisibilityMultiInputTask,
} from '@/tasks/ai-visibility';
import { generateFinalSeoGeoDeck } from '@/tasks/final-report/deckBuilder';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';

describe('Step 3: PDF & Screenshot OCR AI Visibility Ingestion', () => {
  it('parses KPIs, Share of Voice, Cited Domains, and Topics from PDF/OCR text without fabricating missing fields', () => {
    const sampleText = `
      AI Visibility Progress Report
      Visibility Score: 41.5%
      Brand Sentiment: 64 / 100
      Brand Mentions: 132
      Pages Cited: 29

      Share of Voice
      Hilton Garden Inn Bloomington 34%
      Courtyard Bloomington 41%
      Hampton Inn Bloomington 25%

      Top Cited Domains
      tripadvisor.com 38
      hilton.com 27
      reddit.com 14

      Topic Visibility
      Business Travel & Proximity 48%
      Complimentary Breakfast & Amenities 35%
    `;

    const { partial } = parseAiVisibilityText(sampleText, 'Hilton Garden Inn Bloomington');

    expect(partial.visibilityScorePct).toBe(41.5);
    expect(partial.brandSentimentScore).toBe(64);
    expect(partial.brandMentions).toBe(132);
    expect(partial.pagesCited).toBe(29);
    expect(partial.top10CitedDomains?.map((d) => d.domain)).toEqual([
      'tripadvisor.com',
      'hilton.com',
      'reddit.com',
    ]);
    expect(partial.shareOfVoice?.length).toBe(3);
    const sovTotal = (partial.shareOfVoice ?? []).reduce((a, b) => a + b.sovPct, 0);
    expect(Math.round(sovTotal * 10) / 10).toBe(100);
    expect(partial.topicScores?.length).toBe(2);
  });

  it('keeps missing metrics null/zero instead of fabricating them', () => {
    const { partial, warnings } = parseAiVisibilityText(
      'Visibility Score: 33%',
      'Hilton Garden Inn Novi'
    );

    expect(partial.visibilityScorePct).toBe(33);
    expect(partial.brandSentimentScore).toBeNull();
    expect(partial.brandMentions).toBe(0);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('merges multiple screenshots and generates a valid AI Visibility Excel workbook', async () => {
    const pngStub = Buffer.from('89504e470d0a1a0a', 'hex');

    const res = await runAiVisibilityMultiInputTask({
      propertyName: 'Hilton Garden Inn Bloomington',
      files: [
        {
          buffer: pngStub,
          filename: 'kpis-screenshot.png',
          mimeType: 'image/png',
          ocrText: 'Visibility Score: 44%\nBrand Sentiment: 62\nBrand Mentions: 118\nPages Cited: 24',
        },
        {
          buffer: pngStub,
          filename: 'topics-screenshot.jpg',
          mimeType: 'image/jpeg',
          ocrText:
            'Top Cited Domains\ntripadvisor.com 22\nexpedia.com 15\nTopic Visibility\nExtended Stay Suites 52%',
        },
      ],
    });

    expect(res.outputFilename).toBe('Hilton Garden Inn Bloomington - AI Visibility Metrics.xlsx');
    expect(res.summary.visibilityScorePct).toBe(44);
    expect(res.summary.brandSentimentScore).toBe(62);
    expect(res.summary.brandMentions).toBe(118);
    expect(res.summary.pagesCited).toBe(24);
    expect(res.summary.top10CitedDomains[0]).toMatchObject({
      domain: 'tripadvisor.com',
      citations: 22,
      channel: 'OTA',
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.xlsxBuffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toContain('AI KPIs (Slide 4)');
  });

  it('rebuilds workbook cleanly from verified inspector edits', async () => {
    const merged = mergeAiVisibilitySummaries('Hilton Garden Inn Bloomington', [
      { visibilityScorePct: 39, brandSentimentScore: 58, brandMentions: 95, pagesCited: 19 },
    ]);
    const rebuilt = await rebuildAiVisibilityWorkbookFromSummary(merged);
    expect(rebuilt.summary.visibilityScorePct).toBe(39);
    expect(rebuilt.xlsxBuffer.byteLength).toBeGreaterThan(2000);
  });

  it('extracts multiline KPI cards while ignoring benchmark notes like (Target >30%)', () => {
    const multilineOcr = `
      Visibility Score (Target >30%)
      47.2%
      Brand Sentiment (50 = factual neutral)
      71 / 100
      Brand Mentions
      165
      Pages Cited
      34
    `;

    const { partial } = parseAiVisibilityText(multilineOcr, 'Hilton Garden Inn Bloomington');
    expect(partial.visibilityScorePct).toBe(47.2);
    expect(partial.brandSentimentScore).toBe(71);
    expect(partial.brandMentions).toBe(165);
    expect(partial.pagesCited).toBe(34);
  });

  it('builds valid 6-slide PPTX even when Slide 5 and 6 arrays are empty', async () => {
    const base = buildDemoReportPayload('hilton-garden-inn-bloomington');
    base.aiVisibility.shareOfVoice = [];
    base.aiVisibility.top10CitedDomains = [];
    base.aiVisibility.topicScores = [];
    const buf = await generateFinalSeoGeoDeck(base);
    expect(buf.subarray(0, 2).toString('utf8')).toBe('PK');
  });

  it('builds AI Visibility Excel from browser-extracted PDF text (for 30+ MB PDFs)', async () => {
    const res = await runAiVisibilityFromExtractedText({
      propertyName: 'SpringHill Suites Louisville Downtown',
      filename: 'visibility-overview-2026-11-06_to_2026-12-05.pdf',
      extractedText:
        'AI Visibility: 38.4%\nBrand Sentiment: 66\nBrand Mentions: 121\nPages Cited: 27\ntripadvisor.com 31\nmarriott.com 22',
    });
    expect(res.outputFilename).toBe(
      'SpringHill Suites Louisville Downtown - AI Visibility Metrics.xlsx'
    );
    expect(res.summary.visibilityScorePct).toBe(38.4);
    expect(res.summary.brandSentimentScore).toBe(66);
    expect(res.summary.brandMentions).toBe(121);
    expect(res.summary.pagesCited).toBe(27);
  });

  it('embeds framed Slide 4, 5, and 6 dashboard images into 6-slide PPTX cleanly', async () => {
    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const base = buildDemoReportPayload('hilton-garden-inn-bloomington');
    base.aiVisibility.slide4Image = { dataUrl: samplePng, width: 1200, height: 675 };
    base.aiVisibility.slide5Image = { dataUrl: samplePng, width: 1200, height: 620 };
    base.aiVisibility.slide6Image = { dataUrl: samplePng, width: 1200, height: 540 };
    const buf = await generateFinalSeoGeoDeck(base);
    expect(buf.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(buf.byteLength).toBeGreaterThan(20_000);
  });

  it('extracts Semrush truncated OCR KPI cards accurately (AI Visibili / Brand Reputati / Website Citatio)', () => {
    const { partial } = parseAiVisibilityText(
      `AI Visibili...\n9.1%\n-10.3 pts\n127 AI mentions\nBrand Reputati...\n56\nGood (+1)\nWebsite Citatio...\n3\n+1 pages`,
      'The Curtis Denver'
    );
    expect(partial.visibilityScorePct).toBe(9.1);
    expect(partial.brandSentimentScore).toBe(56);
    expect(partial.brandMentions).toBe(127);
    expect(partial.pagesCited).toBe(3);
  });

  it('extracts ellipsis-truncated Semrush cited domain counts (hotels.co.. 84)', () => {
    const { partial } = parseAiVisibilityText(
      `Top 10 Cited Domains\nhotels.co... 84 3.4%\nihg.co... 63 2.5%\nchoicehotels.co... 49 2%`,
      'The Curtis Denver'
    );
    expect(partial.top10CitedDomains).toEqual([
      { domain: 'hotels.co', citations: 84 },
      { domain: 'ihg.co', citations: 63 },
      { domain: 'choicehotels.co', citations: 49 },
    ]);
  });
});
