import { describe, expect, it, vi } from "vitest";
import type { CrawlPageRecord, CrawlRunRecord } from "@/core/crawler";
import { renderSiteCrawlOutput } from "@/tasks/site-crawl/render";
import { buildCrawledPageRows } from "@/lib/crawl-page-rows";

const { getCrawlPagesMock } = vi.hoisted(() => ({ getCrawlPagesMock: vi.fn() }));

vi.mock("@/core/crawler", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/crawler")>();
  return { ...actual, getCrawlPages: getCrawlPagesMock };
});

const run = {
  id: "crawl_1",
  propertyId: null,
  taskRunId: null,
  startUrl: "https://www.example.com/",
  maxPages: 25,
  crawlDepth: 3,
  includePatterns: [],
  excludePatterns: [],
  startedAt: new Date().toISOString(),
  finishedAt: null,
  pagesDiscovered: 2,
  pagesCrawled: 2,
  status: "completed",
  queueState: { frontier: [], visited: [] },
  siteSummary: {
    sitemapUrls: [],
    robotsTxtPresent: true,
    brokenLinks: [],
    redirectChains: [],
    orphanPages: [],
    missingFromSitemap: [],
    jsRenderedPages: [],
    issueCounts: {},
  },
} as unknown as CrawlRunRecord;

function page(url: string, statusCode: number): CrawlPageRecord {
  return {
    crawlRunId: run.id,
    url,
    finalUrl: url,
    statusCode,
    redirectChain: [],
    canonical: null,
    robotsMeta: null,
    title: statusCode === 200 ? "Home" : null,
    metaDescription: null,
    h1H6: [],
    wordCount: statusCode === 200 ? 42 : 0,
    contentHash: "",
    images: [],
    internalLinks: [],
    externalLinks: [],
    hreflang: [],
    jsonLd: [],
    openGraph: {},
    responseTimeMs: 10,
    depth: 0,
    inSitemap: true,
    needsJsRendering: false,
    issues: [],
    crawledAt: new Date().toISOString(),
  };
}

describe("crawled pages table", () => {
  it("includes blocked and successful URLs in the crawl output, capped at maxPages", async () => {
    getCrawlPagesMock.mockResolvedValue([
      page("https://www.example.com/", 200),
      page("https://www.example.com/blocked", 403),
    ]);
    const output = await renderSiteCrawlOutput(run, []);

    expect(output.pages).toHaveLength(2);
    expect(output.pages[1]).toMatchObject({
      url: "https://www.example.com/blocked",
      statusCode: 403,
      issues: ["Blocked by site (HTTP 403)"],
    });
    expect(output.pages[0].issues).toEqual([]);

    getCrawlPagesMock.mockResolvedValue(
      Array.from({ length: 30 }, (_, i) => page(`https://www.example.com/p${i}`, 200)),
    );
    const capped = await renderSiteCrawlOutput({ ...run, maxPages: 5 }, []);
    expect(capped.pages).toHaveLength(5);
  });

  it("makes two rows from one 403 and one 200 page, counting the 403 under With issues", () => {
    const rows = buildCrawledPageRows([
      { url: "https://www.example.com/", statusCode: 200, title: "Home", titleLength: 4, h1Count: 1, wordCount: 42, issues: [] },
      {
        url: "https://www.example.com/blocked",
        statusCode: 403,
        title: "",
        titleLength: 0,
        h1Count: 0,
        wordCount: 0,
        issues: ["Blocked by site (HTTP 403)"],
      },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.statusCode === 200)).toHaveLength(1);
    const withIssues = rows.filter((r) => r.issuesCount > 0 || r.statusCode >= 400);
    expect(withIssues).toHaveLength(1);
    expect(withIssues[0].issues.join(" ")).toContain("Blocked by site");
  });

  it("enriches crawl rows with heading data without adding rows", () => {
    const rows = buildCrawledPageRows(
      [{ url: "https://www.example.com/", statusCode: 200, title: "Home", titleLength: 4, h1Count: 0, wordCount: 42, issues: [] }],
      [
        {
          pageUrl: "https://www.example.com",
          pageTitle: "Home",
          pageStatus: 200,
          category: "",
          subCategory: "",
          targetKeyword: "",
          headings: [{ originalText: "One two three" }],
          h1Count: 1,
          h2Count: 0,
          h3Count: 0,
          h4Count: 0,
          hasSkippedLevels: false,
          issues: ["Missing meta description"],
          recommendationSummary: "Add a description",
        },
      ] as never,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ h1Count: 1, words: 3, issuesCount: 1 });
    expect(rows[0].headingsSummary).toBe("Add a description");
  });
});
