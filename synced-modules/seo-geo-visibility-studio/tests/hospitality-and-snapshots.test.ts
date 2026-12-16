import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  classifyHospitalityKeyword,
  classifyHospitalityUrl,
  summarizeChannelCitations,
} from '@/lib/hospitality-classifier';
import {
  computeSnapshotDeltas,
  getPropertyTrendSummary,
  saveReportSnapshot,
} from '@/db/snapshots';
import { writeAiVisibilityWorkbook } from '@/tasks/ai-visibility/writer';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';

describe('Phase 2: Hospitality Channel Classifier (OTA vs. Brand Direct)', () => {
  it('classifies URLs and domains into Brand Direct, OTA, Editorial & Press, and Local & Maps', () => {
    const opts = {
      propertyDomain: 'https://www.grandriverhotel.com',
      propertyName: 'Grand River Hotel Detroit',
    };

    expect(classifyHospitalityUrl('https://www.grandriverhotel.com/rooms', opts)).toBe('Brand Direct');
    expect(classifyHospitalityUrl('booking.grandriverhotel.com', opts)).toBe('Brand Direct');

    // Brand chain inference when propertyDomain is omitted
    expect(
      classifyHospitalityUrl('hilton.com', { propertyName: 'Hilton Garden Inn Bloomington' })
    ).toBe('Brand Direct');
    expect(
      classifyHospitalityUrl('marriott.com', { propertyName: 'Residence Inn Houston Westchase' })
    ).toBe('Brand Direct');

    // OTAs (including Semrush ellipsis-truncated domains)
    for (const ota of [
      'booking.com',
      'https://www.expedia.com/Detroit-Hotels',
      'hotels.com',
      'hotels.co..',
      'tripadvisor.com',
      'agoda.com',
      'airbnb.com',
      'kayak.com',
      'priceline.com',
    ]) {
      expect(classifyHospitalityUrl(ota, opts)).toBe('OTA');
    }

    // Local & Maps
    for (const local of [
      'https://maps.google.com/?q=Grand+River+Hotel',
      'https://www.google.com/maps/place/Grand+River',
      'yelp.com',
      'maps.apple.com',
      'foursquare.com',
    ]) {
      expect(classifyHospitalityUrl(local, opts)).toBe('Local & Maps');
    }

    // Editorial & Press
    for (const press of ['forbes.com', 'visitdetroit.com', 'lonelyplanet.com', 'cntraveler.com']) {
      expect(classifyHospitalityUrl(press, opts)).toBe('Editorial & Press');
    }
  });

  it('classifies hospitality keywords accurately', () => {
    const opts = { propertyName: 'Grand River Hotel Detroit' };
    expect(classifyHospitalityKeyword('grand river hotel detroit suites', opts)).toBe('Brand Direct');
    expect(classifyHospitalityKeyword('expedia detroit hotels', opts)).toBe('OTA');
    expect(classifyHospitalityKeyword('hotels near me directions', opts)).toBe('Local & Maps');
    expect(classifyHospitalityKeyword('best boutique hotels in downtown detroit', opts)).toBe(
      'Editorial & Press'
    );
  });

  it('computes Direct vs. OTA citation share breakdown and writes it into Step 3 Excel', async () => {
    const breakdown = summarizeChannelCitations(
      [
        { domain: 'hilton.com', citations: 30 },
        { domain: 'booking.com', citations: 25 },
        { domain: 'expedia.com', citations: 25 },
        { domain: 'visitdetroit.com', citations: 10 },
        { domain: 'yelp.com', citations: 10 },
      ],
      { propertyName: 'Hilton Garden Inn Detroit' }
    );

    expect(breakdown.totalCitations).toBe(100);
    expect(breakdown.brandDirectPct).toBe(30);
    expect(breakdown.otaPct).toBe(50);
    expect(breakdown.editorialPressPct).toBe(10);
    expect(breakdown.localMapsPct).toBe(10);
    // 30 / (30 + 50) = 37.5%
    expect(breakdown.directVsOtaSharePct).toBe(37.5);

    const xlsxBuf = await writeAiVisibilityWorkbook(
      {
        propertyName: 'Hilton Garden Inn Detroit',
        visibilityScorePct: 44.5,
        brandSentimentScore: 66,
        brandMentions: 82,
        pagesCited: 41,
        shareOfVoice: [{ hotelName: 'Hilton Garden Inn Detroit', mentions: 82, sovPct: 100, isClient: true }],
        top10CitedDomains: breakdown.taggedDomains,
        channelBreakdown: breakdown,
        topicScores: [{ topic: 'Business Travel', visibilityPct: 50 }],
        platformBreakdown: [],
      },
      []
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
    expect(wb.getWorksheet('Channel Split (Direct vs OTA)')).toBeDefined();
    const citedSheet = wb.getWorksheet('Top Cited Domains');
    expect(citedSheet?.getRow(1).values).toEqual([undefined, 'Domain', 'Citations', 'Hospitality Channel']);
    expect(citedSheet?.getRow(2).values).toEqual([undefined, 'hilton.com', 30, 'Brand Direct']);
  });
});

describe('Phase 2: Historical Report Snapshots & MoM Delta Tracking', () => {
  const tempFiles: string[] = [];

  afterEach(() => {
    for (const file of tempFiles.splice(0)) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  it('computes MoM deltas accurately across multiple snapshots', () => {
    const trends = computeSnapshotDeltas([
      {
        reportDate: '2026-01-01',
        visibilityScorePct: 31.2,
        shareOfVoicePct: 22.0,
        brandSentimentScore: 54.0,
        netRefDomains: 80,
      },
      {
        reportDate: '2026-02-01',
        visibilityScorePct: 38.7,
        shareOfVoicePct: 26.5,
        brandSentimentScore: 51.5,
        netRefDomains: 92,
      },
    ]);

    expect(trends.previousDate).toBe('2026-01-01');
    expect(trends.latestDate).toBe('2026-02-01');
    expect(trends.visibilityScore).toEqual({
      current: 38.7,
      previous: 31.2,
      delta: 7.5,
      direction: 'up',
    });
    expect(trends.shareOfVoice).toEqual({
      current: 26.5,
      previous: 22.0,
      delta: 4.5,
      direction: 'up',
    });
    expect(trends.brandSentiment).toEqual({
      current: 51.5,
      previous: 54.0,
      delta: -2.5,
      direction: 'down',
    });
    expect(trends.netRefDomains).toEqual({
      current: 92,
      previous: 80,
      delta: 12,
      direction: 'up',
    });
  });

  it('persists snapshots in SQLite via Drizzle and retrieves ordered MoM comparison', async () => {
    const dbPath = path.join(os.tmpdir(), `sgv-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
    tempFiles.push(dbPath);
    const dbUrl = `file:${dbPath}`;

    const janPayload = buildDemoReportPayload('hilton-detroit');
    janPayload.aiVisibility.visibilityScorePct = 34.0;
    janPayload.aiVisibility.brandSentimentScore = 58;
    janPayload.backlinks.projectEndRefDomains = 95;

    const febPayload = buildDemoReportPayload('hilton-detroit');
    febPayload.aiVisibility.visibilityScorePct = 41.5;
    febPayload.aiVisibility.brandSentimentScore = 64;
    febPayload.backlinks.projectEndRefDomains = 108;

    await saveReportSnapshot(
      { propertySlug: 'hilton-detroit', reportDate: '2026-01-31', payload: janPayload },
      dbUrl
    );
    await saveReportSnapshot(
      { propertySlug: 'hilton-detroit', reportDate: '2026-02-28', payload: febPayload },
      dbUrl
    );

    const { latestPayload, trends } = await getPropertyTrendSummary('hilton-detroit', dbUrl);
    expect(latestPayload?.aiVisibility.visibilityScorePct).toBe(41.5);
    expect(trends.history).toHaveLength(2);
    expect(trends.visibilityScore.delta).toBe(7.5);
    expect(trends.brandSentiment.delta).toBe(6);
    expect(trends.netRefDomains.delta).toBe(13);
  });
});
