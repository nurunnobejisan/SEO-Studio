import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  buildHospitality20Prompts,
  computeBrandSentimentScore,
  runLiveGeoProbe,
  type AiSearchProvider,
} from '@/tasks/ai-visibility/providers';
import { generateFinalSeoGeoDeck } from '@/tasks/final-report/deckBuilder';
import { buildDemoReportPayload } from '@/tasks/final-report/sampleData';

describe('Phase 3: Live 20-Query GEO Probe, CompSet Benchmarking & White-Labeling', () => {
  it('generates exactly 20 hospitality prompts covering 5 guest-intent topics', () => {
    const prompts = buildHospitality20Prompts('Hilton Garden Inn Bloomington', 'Bloomington, MN');
    expect(prompts).toHaveLength(20);
    const uniqueTopics = new Set(prompts.map((p) => p.topic));
    expect(uniqueTopics.size).toBe(5);
    expect(prompts.every((p) => p.prompt.includes('Bloomington, MN'))).toBe(true);
  });

  it('scores Brand Sentiment anchored at the 50 neutral baseline', () => {
    expect(
      computeBrandSentimentScore(
        'Hilton Garden Inn Bloomington is located 2 blocks from the mall.',
        'Hilton Garden Inn Bloomington'
      )
    ).toBe(50);

    const positive = computeBrandSentimentScore(
      'Hilton Garden Inn Bloomington is an excellent, modern, clean, and highly rated hotel with friendly staff.',
      'Hilton Garden Inn Bloomington'
    );
    expect(positive).not.toBeNull();
    expect(positive!).toBeGreaterThan(60);

    const negative = computeBrandSentimentScore(
      'Guests noted Hilton Garden Inn Bloomington felt outdated, noisy, and overpriced with slow service.',
      'Hilton Garden Inn Bloomington'
    );
    expect(negative).not.toBeNull();
    expect(negative!).toBeLessThan(40);
  });

  it('runs Live 20-Query Probe with mocked providers, normalizes Share of Voice to 100.0%, and builds CompSet benchmarks', async () => {
    const mockOpenAi: AiSearchProvider = {
      id: 'openai',
      label: 'ChatGPT',
      isConfigured: () => true,
      async query(prompt) {
        if (prompt.toLowerCase().includes('business') || prompt.toLowerCase().includes('best')) {
          return {
            answerText:
              'Top choices include Hilton Garden Inn Bloomington (excellent clean rooms and convenient location) and Courtyard Bloomington (modern rooms). Hampton Inn Bloomington is also mentioned.',
            citedUrls: [
              'https://www.hilton.com/en/hotels/mspblgi-hilton-garden-inn-bloomington/',
              'https://www.booking.com/hotel/us/bloomington.html',
            ],
          };
        }
        return {
          answerText:
            'Courtyard Bloomington and Embassy Suites Bloomington are popular options, though some reviews note Embassy Suites Bloomington feels outdated.',
          citedUrls: [
            'https://www.tripadvisor.com/Hotels-g42881-Bloomington.html',
            'https://www.visitbloomington.com/hotels/',
          ],
        };
      },
    };

    const mockPerplexity: AiSearchProvider = {
      id: 'perplexity',
      label: 'Perplexity',
      isConfigured: () => true,
      async query() {
        return {
          answerText:
            'Hilton Garden Inn Bloomington is highly rated for spacious suites and friendly service. Courtyard Bloomington is a solid business alternative.',
          citedUrls: [
            'https://www.hilton.com/en/hotels/mspblgi-hilton-garden-inn-bloomington/',
            'https://www.expedia.com/Bloomington-Hotels',
            'https://www.yelp.com/biz/hilton-garden-inn-bloomington',
          ],
        };
      },
    };

    const result = await runLiveGeoProbe({
      propertyName: 'Hilton Garden Inn Bloomington',
      propertyDomain: 'hilton.com',
      location: 'Bloomington, MN',
      compSet: [
        { name: 'Courtyard Bloomington', domain: 'marriott.com' },
        { name: 'Hampton Inn Bloomington' },
        { name: 'Embassy Suites Bloomington' },
      ],
      providers: [mockOpenAi, mockPerplexity],
      concurrency: 8,
    });

    expect(result.providersUsed).toEqual(['ChatGPT', 'Perplexity']);
    expect(result.promptRows).toHaveLength(40); // 20 prompts x 2 providers
    expect(result.summary.visibilityScorePct).toBeGreaterThan(50);
    expect(result.summary.brandSentimentScore).toBeGreaterThan(50);
    expect(result.summary.pagesCited).toBe(6);

    // Share of Voice MUST sum strictly to 100.0%
    const sovSum =
      Math.round(
        result.summary.shareOfVoice.reduce((acc, s) => acc + s.sovPct, 0) * 10
      ) / 10;
    expect(sovSum).toBe(100);

    // CompSet benchmarks should include client + 3 competitors
    expect(result.summary.compSetBenchmarks).toHaveLength(4);
    const clientBench = result.summary.compSetBenchmarks.find((b) => b.isClient);
    expect(clientBench?.hotelName).toBe('Hilton Garden Inn Bloomington');
    expect(clientBench?.sentimentScore).toBeGreaterThan(50);

    // Channel breakdown should classify Brand Direct, OTA, Editorial & Press, and Local & Maps
    expect(result.summary.channelBreakdown?.brandDirectCitations).toBeGreaterThan(0);
    expect(result.summary.channelBreakdown?.otaCitations).toBeGreaterThan(0);
    expect(result.summary.channelBreakdown?.editorialPressCitations).toBeGreaterThan(0);
    expect(result.summary.channelBreakdown?.localMapsCitations).toBeGreaterThan(0);

    // Excel workbook should be valid and contain expected worksheets
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(result.xlsxBuffer as unknown as ArrayBuffer);
    expect(wb.getWorksheet('AI KPIs (Slide 4)')).toBeDefined();
    expect(wb.getWorksheet('Share of Voice (Slide 5)')).toBeDefined();
    expect(wb.getWorksheet('Channel Split (Direct vs OTA)')).toBeDefined();
    expect(wb.getWorksheet('Prompt Audit Log')?.rowCount).toBe(41); // header + 40 rows
  });

  it('generates a valid 6-slide PPTX deck with CompSet benchmarks and custom agency white-labeling', async () => {
    const payload = buildDemoReportPayload('hilton-bloomington');
    payload.compSet = [
      { name: 'Courtyard Bloomington', domain: 'marriott.com' },
      { name: 'Hampton Inn Bloomington' },
    ];
    payload.agencyBranding = {
      agencyName: 'Horizon Hospitality Digital',
      primaryColor: '#1E40AF',
    };
    payload.aiVisibility.compSetBenchmarks = [
      {
        hotelName: payload.propertyName,
        domain: 'hilton.com',
        isClient: true,
        mentions: 42,
        sovPct: 42.0,
        sentimentScore: 68,
      },
      {
        hotelName: 'Courtyard Bloomington',
        domain: 'marriott.com',
        isClient: false,
        mentions: 35,
        sovPct: 35.0,
        sentimentScore: 56,
      },
      {
        hotelName: 'Hampton Inn Bloomington',
        isClient: false,
        mentions: 23,
        sovPct: 23.0,
        sentimentScore: 52,
      },
    ];

    const pptxBuffer = await generateFinalSeoGeoDeck(payload);
    expect(Buffer.isBuffer(pptxBuffer)).toBe(true);
    expect(pptxBuffer.length).toBeGreaterThan(15_000);
    // Valid PPTX is a ZIP archive starting with "PK"
    expect(pptxBuffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
