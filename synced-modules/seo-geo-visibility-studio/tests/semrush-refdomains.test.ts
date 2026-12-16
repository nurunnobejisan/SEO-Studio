import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { buildRefDomainsFilename } from '@/tasks/semrush-refdomains/filename';
import {
  checkStaticBrandSafety,
  crawlAndValidateDomain,
  DomainCrawlResult,
} from '@/tasks/semrush-refdomains/crawler';
import {
  resolveReportingWindow,
  transformRefDomains,
} from '@/tasks/semrush-refdomains/transformer';
import { runSemrushRefDomainsTask } from '@/tasks/semrush-refdomains';
import { RawRefDomainRow } from '@/tasks/semrush-refdomains/parser';

function buildXlsxBuffer(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

describe('Step 2: Semrush Referring Domains Pipeline', () => {
  it('formats property filename while preserving " - " and stripping illegal chars', () => {
    expect(
      buildRefDomainsFilename('Residence Inn by Marriott Houston Westchase on Westheimer')
    ).toBe('Residence Inn by Marriott Houston Westchase on Westheimer - Referring Domains.xlsx');

    expect(buildRefDomainsFilename('Hilton / Garden: Inn? Detroit*Novi')).toBe(
      'Hilton Garden Inn DetroitNovi - Referring Domains.xlsx'
    );
  });

  it('rejects missing property name with a clear error', async () => {
    const buf = buildXlsxBuffer([
      ['Domain', 'Domain ascore', 'Backlinks'],
      ['visitdetroit.com', 55, 4],
    ]);

    await expect(
      runSemrushRefDomainsTask({
        propertyName: '   ',
        fileBuffer: buf,
        originalFilename: 'test.xlsx',
      })
    ).rejects.toThrow(/select a property/i);
  });

  it('excludes ascore <= 6, separates 2025 lost domains, and filters dead/bad domains', () => {
    const rawRows: RawRefDomainRow[] = [
      {
        domain: 'visitdetroit.com',
        ascore: 62,
        backlinks: 5,
        firstSeen: '2025-03-10',
        lastSeen: '2025-11-01',
        lostDate: null,
        status: 'New',
        category: 'Travel',
      },
      {
        domain: 'wikivoyage.org',
        ascore: 78,
        backlinks: 2,
        firstSeen: '2024-04-01',
        lastSeen: '2025-11-10',
        lostDate: null,
        status: 'Active',
        category: 'Reference',
      },
      {
        domain: 'lowscore6.com',
        ascore: 6,
        backlinks: 3,
        firstSeen: '2025-01-01',
        lastSeen: '2025-09-01',
        lostDate: null,
        status: 'Active',
        category: '',
      },
      {
        domain: 'lowscore4.com',
        ascore: 4,
        backlinks: 1,
        firstSeen: '2025-01-01',
        lastSeen: '2025-09-01',
        lostDate: null,
        status: 'Active',
        category: '',
      },
      {
        domain: 'best-casino-deals.com',
        ascore: 45,
        backlinks: 10,
        firstSeen: '2025-02-01',
        lastSeen: '2025-09-01',
        lostDate: null,
        status: 'Active',
        category: '',
      },
      {
        domain: 'parked-domain.com',
        ascore: 25,
        backlinks: 2,
        firstSeen: '2025-02-01',
        lastSeen: '2025-09-01',
        lostDate: null,
        status: 'Active',
        category: '',
      },
      {
        domain: 'lost-2025-guide.org',
        ascore: 31,
        backlinks: 4,
        firstSeen: '2023-05-01',
        lastSeen: '2025-07-15',
        lostDate: '2025-07-15',
        status: 'Lost',
        category: '',
      },
      {
        domain: 'lost-2024-old.org',
        ascore: 38,
        backlinks: 2,
        firstSeen: '2022-05-01',
        lastSeen: '2024-06-15',
        lostDate: '2024-06-15',
        status: 'Lost',
        category: '',
      },
    ];

    const crawlMap = new Map<string, DomainCrawlResult>([
      [
        'visitdetroit.com',
        { domain: 'visitdetroit.com', isValidWebsite: true, httpStatus: 200, pageTitle: 'Visit Detroit', rejectionReason: null },
      ],
      [
        'wikivoyage.org',
        { domain: 'wikivoyage.org', isValidWebsite: true, httpStatus: 200, pageTitle: 'Wikivoyage', rejectionReason: null },
      ],
      [
        'parked-domain.com',
        { domain: 'parked-domain.com', isValidWebsite: false, httpStatus: 200, pageTitle: '', rejectionReason: 'Parked' },
      ],
    ]);

    const result = transformRefDomains(
      'Hilton Garden Inn Detroit/Novi',
      rawRows,
      crawlMap,
      { startBacklinks: 2, startRefDomains: 1 }
    );

    expect(result.activeAndNewDomains.map((d) => d.domain)).toEqual([
      'wikivoyage.org',
      'visitdetroit.com',
    ]);
    expect(result.lostDomains2025.map((d) => d.domain)).toEqual(['lost-2025-guide.org']);
    expect(result.slide3Summary.excludedLowAscoreCount).toBe(2);
    expect(result.slide3Summary.excludedBadOrDeadCount).toBe(2); // casino + parked
    expect(result.slide3Summary.highAuthorityCount20to100).toBe(2);
    expect(result.slide3Summary.projectEndBacklinks).toBe(7);
    expect(result.slide3Summary.backlinksGain).toBe(5);
    expect(result.slide3Summary.projectEndRefDomains).toBe(2);
    expect(result.slide3Summary.refDomainsGain).toBe(1);
    expect(result.slide3Summary.progressAnalysisText).toContain(
      'total backlinks increased from 2 to 7, representing a gain of 5 backlinks'
    );
  });

  it('detects spam TLDs, gambling/adult keywords, and raw IPs in static brand-safety check', () => {
    expect(checkStaticBrandSafety('promo.xyz')).toMatch(/TLD/i);
    expect(checkStaticBrandSafety('vegas-jackpot-hotel.com')).toMatch(/brand-safety/i);
    expect(checkStaticBrandSafety('192.168.1.50')).toMatch(/IP/i);
    expect(checkStaticBrandSafety('tripadvisor.com')).toBeNull();
  });

  it('runs end-to-end with mocked crawler and writes 3 styled Excel worksheets', async () => {
    const buffer = buildXlsxBuffer([
      ['Domain', 'Domain ascore', 'Backlinks', 'First seen', 'Last seen', 'Status'],
      ['visitdetroit.com', 58, 6, '2025-03-01', '2025-11-10', 'New'],
      ['deadsite.org', 44, 3, '2025-04-01', '2025-11-01', 'Active'],
      ['lowscore.net', 5, 10, '2025-01-01', '2025-11-01', 'Active'],
      ['oldguide2025.com', 28, 2, '2024-01-01', '2025-09-12', 'Lost'],
    ]);

    const res = await runSemrushRefDomainsTask({
      propertyName: 'Hilton Garden Inn Detroit/Novi',
      fileBuffer: buffer,
      originalFilename: 'backlinks_refdomains.xlsx',
      baseline: { startBacklinks: 100, startRefDomains: 20 },
      validator: async (domain) => ({
        domain,
        isValidWebsite: domain === 'visitdetroit.com',
        httpStatus: domain === 'visitdetroit.com' ? 200 : 404,
        pageTitle: domain === 'visitdetroit.com' ? 'Visit Detroit Official' : '',
        rejectionReason: domain === 'visitdetroit.com' ? null : 'HTTP 404',
      }),
    });

    expect(res.outputFilename).toBe('Hilton Garden Inn DetroitNovi - Referring Domains.xlsx');
    expect(res.summary.projectEndRefDomains).toBe(1);
    expect(res.summary.topLostReferringDomains2025).toEqual(['oldguide2025.com']);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.xlsxBuffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Referring Domains', 'Bot-Blocked Review']);
    const sheet = wb.worksheets[0];
    expect(sheet).toBeDefined();
    const headerRow = sheet?.getRow(1).values as unknown[];
    expect(headerRow.slice(1)).toEqual([
      'Domain ascore',
      'Domain',
      'Backlinks',
      'First seen',
      'Last seen',
    ]);
    const firstRow = sheet?.getRow(2).values as unknown[];
    expect(firstRow.slice(1)).toEqual([58, 'visitdetroit.com', 6, '2025-03-01', '2025-11-10']);
  });

  it('pushes top 3 Last seen domains into Lost Referring Domains when no explicit Lost URLs exist', async () => {
    const buffer = buildXlsxBuffer([
      ['Domain', 'Domain ascore', 'Backlinks', 'First seen', 'Last seen'],
      ['stale-one.org', 48, 3, '2024-02-01', '2025-02-10'],
      ['stale-two.com', 52, 2, '2024-05-01', '2025-03-14'],
      ['stale-three.net', 35, 1, '2024-06-01', '2025-04-20'],
      ['fresh-active.com', 80, 12, '2024-01-01', '2026-03-01'],
      ['lowscore.biz', 4, 1, '2024-01-01', '2025-01-01'],
    ]);

    const res = await runSemrushRefDomainsTask({
      propertyName: 'Hilton Garden Inn Bloomington',
      fileBuffer: buffer,
      originalFilename: 'backlinks_refdomains.xlsx',
      validator: async (domain) => ({
        domain,
        isValidWebsite: true,
        httpStatus: 200,
        pageTitle: domain,
        rejectionReason: null,
      }),
    });

    expect(res.summary.topLostReferringDomains2025).toHaveLength(3);
    expect(res.summary.topLostReferringDomains2025).toEqual([
      'stale-two.com',
      'stale-one.org',
      'stale-three.net',
    ]);
    expect(res.warnings.some((w) => w.includes('Last seen'))).toBe(true);
  });

  it('pads Lost Referring Domains to 3 from Last seen when pad-to-3 mode is selected', async () => {
    const buffer = buildXlsxBuffer([
      ['Domain', 'Domain ascore', 'Backlinks', 'First seen', 'Last seen', 'Status'],
      ['explicit-lost.com', 70, 5, '2024-01-01', '2025-06-01', 'Lost'],
      ['stale-2025-a.org', 45, 2, '2024-02-01', '2025-02-15', 'Active'],
      ['stale-2025-b.org', 40, 2, '2024-03-01', '2025-04-15', 'Active'],
      ['fresh-2026.com', 85, 8, '2024-01-01', '2026-02-01', 'Active'],
    ]);

    const res = await runSemrushRefDomainsTask({
      propertyName: 'Hilton Garden Inn Bloomington',
      fileBuffer: buffer,
      originalFilename: 'backlinks_refdomains.xlsx',
      baseline: { lastSeenFallback: 'pad-to-3' },
      validator: async (domain) => ({
        domain,
        isValidWebsite: true,
        httpStatus: 200,
        pageTitle: domain,
        rejectionReason: null,
      }),
    });

    expect(res.summary.topLostReferringDomains2025).toEqual([
      'explicit-lost.com',
      'stale-2025-a.org',
      'stale-2025-b.org',
    ]);
  });

  it('infers dynamic reporting windows in auto, mom, qoq, yoy, and custom modes without hardcoded 2025', () => {
    const rawRows: RawRefDomainRow[] = [
      {
        domain: 'recent-press.com',
        ascore: 68,
        backlinks: 4,
        firstSeen: '2026-08-10',
        lastSeen: '2026-09-15',
        lostDate: null,
        status: 'Active',
        category: 'News',
      },
      {
        domain: 'lost-recent-mom.org',
        ascore: 42,
        backlinks: 2,
        firstSeen: '2025-02-01',
        lastSeen: '2026-09-01',
        lostDate: '2026-09-01',
        status: 'Lost',
        category: '',
      },
      {
        domain: 'lost-two-months-ago.org',
        ascore: 50,
        backlinks: 3,
        firstSeen: '2025-01-01',
        lastSeen: '2026-07-10',
        lostDate: '2026-07-10',
        status: 'Lost',
        category: '',
      },
      {
        domain: 'lost-way-back-2024.org',
        ascore: 55,
        backlinks: 2,
        firstSeen: '2022-01-01',
        lastSeen: '2024-06-01',
        lostDate: '2024-06-01',
        status: 'Lost',
        category: '',
      },
    ];

    const crawlMap = new Map<string, DomainCrawlResult>([
      [
        'recent-press.com',
        {
          domain: 'recent-press.com',
          classification: 'verified_safe',
          isValidWebsite: true,
          httpStatus: 200,
          pageTitle: 'Recent Press',
          rejectionReason: null,
        },
      ],
    ]);

    // Auto mode infers latest CSV timestamp (2026-09-15) -> trailing 12m (2025-09-15 to 2026-09-15)
    const autoWindow = resolveReportingWindow(rawRows, { mode: 'auto' });
    expect(autoWindow.endDate).toBe('2026-09-15');
    expect(autoWindow.startDate).toBe('2025-09-15');
    const autoRes = transformRefDomains('Grand Hotel', rawRows, crawlMap, {
      reportingWindow: { mode: 'auto' },
    });
    expect(autoRes.lostDomains.map((d) => d.domain)).toEqual([
      'lost-two-months-ago.org',
      'lost-recent-mom.org',
    ]);
    expect(autoRes.slide3Summary.progressAnalysisText).toContain('Auto (2025-09-15 to 2026-09-15)');

    // MoM mode (2026-08-15 to 2026-09-15) -> only includes lost-recent-mom.org
    const momRes = transformRefDomains('Grand Hotel', rawRows, crawlMap, {
      reportingWindow: { mode: 'mom' },
      lastSeenFallback: 'off',
    });
    expect(momRes.lostDomains.map((d) => d.domain)).toEqual(['lost-recent-mom.org']);
    expect(momRes.slide3Summary.reportingWindow?.mode).toBe('mom');

    // Custom window targeting 2024 -> isolates only lost-way-back-2024.org
    const customRes = transformRefDomains('Grand Hotel', rawRows, crawlMap, {
      reportingWindow: { mode: 'custom', startDate: '2024-01-01', endDate: '2024-12-31' },
      lastSeenFallback: 'off',
    });
    expect(customRes.lostDomains.map((d) => d.domain)).toEqual(['lost-way-back-2024.org']);
  });

  it('catches 301/302 redirect chains and meta-refresh redirects to parked or affiliate pages', async () => {
    // 1. 301 -> 302 -> sedoparking.com
    const fetchRedirectParked: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://sneaky-hotel-blog.com') {
        return new Response(null, {
          status: 301,
          headers: { location: 'https://intermediate-hop.com/go' },
        });
      }
      if (url === 'https://intermediate-hop.com/go') {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://sedoparking.com/buy-this' },
        });
      }
      return new Response('<html><title>OK</title></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    };

    const res1 = await crawlAndValidateDomain('sneaky-hotel-blog.com', {
      fetchImpl: fetchRedirectParked,
      ascore: 40,
    });
    expect(res1.classification).toBe('unsafe_or_dead');
    expect(res1.isValidWebsite).toBe(false);
    expect(res1.rejectionReason).toMatch(/parked|affiliate/i);
    expect(res1.redirectChain).toContain('https://sedoparking.com/buy-this');

    // 2. HTML <meta http-equiv="refresh"> -> parked page
    const fetchMetaRefresh: typeof fetch = async (input) => {
      const url = String(input);
      if (url === 'https://meta-hop-site.org') {
        return new Response(
          '<html><head><meta http-equiv="refresh" content="0; url=https://landing-target.org/offer"></head></html>',
          { status: 200, headers: { 'content-type': 'text/html' } }
        );
      }
      return new Response(
        '<html><head><title>For Sale</title></head><body>This domain is for sale!</body></html>',
        { status: 200, headers: { 'content-type': 'text/html' } }
      );
    };

    const res2 = await crawlAndValidateDomain('meta-hop-site.org', {
      fetchImpl: fetchMetaRefresh,
      ascore: 35,
    });
    expect(res2.classification).toBe('unsafe_or_dead');
    expect(res2.isValidWebsite).toBe(false);
    expect(res2.rejectionReason).toMatch(/for-sale|parked/i);
    expect(res2.redirectChain).toEqual([
      'https://meta-hop-site.org',
      'https://landing-target.org/offer',
    ]);
  });

  it('classifies HTTP 403/429 on high-authority press domains as bot_blocked_review and writes Bot-Blocked Review tab', async () => {
    const fetch403: typeof fetch = async () =>
      new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/html' } });

    const highAuth = await crawlAndValidateDomain('forbes-hospitality.com', {
      fetchImpl: fetch403,
      ascore: 82,
    });
    expect(highAuth.classification).toBe('bot_blocked_review');
    expect(highAuth.httpStatus).toBe(403);

    const lowAuth = await crawlAndValidateDomain('tiny-blog-403.com', {
      fetchImpl: fetch403,
      ascore: 12,
    });
    expect(lowAuth.classification).toBe('unsafe_or_dead');

    // End-to-end workbook check
    const buffer = buildXlsxBuffer([
      ['Domain', 'Domain ascore', 'Backlinks', 'First seen', 'Last seen', 'Status'],
      ['visitdetroit.com', 62, 6, '2026-03-01', '2026-10-10', 'New'],
      ['condenast-traveler.com', 88, 3, '2026-04-01', '2026-10-12', 'Active'],
      ['small-blocked.net', 10, 1, '2026-02-01', '2026-10-01', 'Active'],
    ]);

    const res = await runSemrushRefDomainsTask({
      propertyName: 'The Grand Hotel',
      fileBuffer: buffer,
      originalFilename: 'refdomains.xlsx',
      validator: async (domain, opts) => {
        if (domain === 'visitdetroit.com') {
          return {
            domain,
            classification: 'verified_safe',
            isValidWebsite: true,
            httpStatus: 200,
            pageTitle: 'Visit Detroit',
            rejectionReason: null,
          };
        }
        return crawlAndValidateDomain(domain, { ...opts, fetchImpl: fetch403 });
      },
    });

    expect(res.summary.projectEndRefDomains).toBe(1);
    expect(res.summary.botBlockedReviewCount).toBe(1);
    expect(res.summary.excludedBadOrDeadCount).toBe(1);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.xlsxBuffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Referring Domains', 'Bot-Blocked Review']);
    const reviewSheet = wb.getWorksheet('Bot-Blocked Review');
    expect(reviewSheet?.rowCount).toBe(2);
    const reviewRow = reviewSheet?.getRow(2).values as unknown[];
    expect(reviewRow[1]).toBe(88);
    expect(reviewRow[2]).toBe('condenast-traveler.com');
    expect(reviewRow[4]).toBe(403);
  });
});
