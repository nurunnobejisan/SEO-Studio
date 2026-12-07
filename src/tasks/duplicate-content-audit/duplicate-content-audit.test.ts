import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createCrawlRun, upsertCrawlPages, type CrawlPageRecord, type FetchPageResult } from "@/core/crawler";
import { runDuplicateContentAuditTask } from "./index";
import { detectDeterministicDuplicateClusters } from "./prompt";
import { validateDuplicateContentRows } from "./validator";

const FIXTURE_PATH = path.resolve(__dirname, "../../../tests/fixtures/duplicate-content-audit.json");
const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf-8")) as {
  property: { name: string; brand: string; city: string; state: string; url: string };
  rows: unknown[];
};

function makePage(overrides: Partial<CrawlPageRecord>): CrawlPageRecord {
  return {
    crawlRunId: "run-1",
    url: "https://harborview.example.com/dining",
    finalUrl: "https://harborview.example.com/dining",
    statusCode: 200,
    redirectChain: [],
    canonical: null,
    robotsMeta: null,
    title: "Dining | The Harborview Hotel",
    metaDescription: "Coastal dining in Charleston",
    h1H6: [{ level: 1, text: "Dining" }],
    wordCount: 400,
    contentHash: "same-hash",
    images: [],
    internalLinks: [],
    externalLinks: [],
    hreflang: [],
    jsonLd: [],
    openGraph: {},
    responseTimeMs: 120,
    depth: 1,
    inSitemap: true,
    needsJsRendering: false,
    issues: [],
    crawledAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("tasks/duplicate-content-audit", () => {
  it("detects exact contentHash duplicates, duplicate titles/meta, and thin pages", () => {
    const { clusters, summary } = detectDeterministicDuplicateClusters([
      makePage({ url: "https://harborview.example.com/dining" }),
      makePage({ url: "https://harborview.example.com/restaurants" }),
      makePage({
        url: "https://harborview.example.com/faq",
        title: "FAQ",
        metaDescription: "Frequently asked questions",
        contentHash: "faq-hash",
        wordCount: 110,
      }),
    ]);

    expect(summary.exactDuplicateClusters).toBe(1);
    expect(summary.duplicateTitleGroups).toBe(1);
    expect(summary.duplicateMetaGroups).toBe(1);
    expect(summary.thinPageCount).toBe(1);
    expect(clusters.length).toBeGreaterThanOrEqual(4);
  });

  it("rejects ungrounded URLs in validator", () => {
    const outcome = validateDuplicateContentRows({
      draft: [
        {
          clusterType: "thin-content",
          primaryUrl: "https://harborview.example.com/not-crawled",
          affectedUrls: ["https://harborview.example.com/not-crawled"],
          severity: "medium",
          recommendedAction: "expand-content",
          rationale: "Thin",
        },
      ],
      clusters: [],
      allowedUrls: new Set(["https://harborview.example.com/dining"]),
    });
    expect(outcome.valid).toBe(false);
  });

  it("runs full duplicate-content-audit pipeline end-to-end with fixture", async () => {
    const crawl = await createCrawlRun({
      propertyId: null,
      taskRunId: null,
      startUrl: fixture.property.url,
      maxPages: 10,
      crawlDepth: 2,
      includePatterns: [],
      excludePatterns: [],
      queueState: {
        frontier: [],
        visited: [],
        sitemapUrls: [],
        sitemapStatuses: [],
        robots: { allow: [], disallow: [], sitemaps: [], raw: "" },
      },
      pagesDiscovered: 3,
    });

    await upsertCrawlPages(crawl.id, [
      makePage({ crawlRunId: crawl.id, url: "https://harborview.example.com/dining" }),
      makePage({ crawlRunId: crawl.id, url: "https://harborview.example.com/restaurants" }),
      makePage({
        crawlRunId: crawl.id,
        url: "https://harborview.example.com/faq",
        title: "FAQ",
        metaDescription: "Frequently asked questions",
        contentHash: "faq-hash",
        wordCount: 110,
      }),
    ]);

    const result = await runDuplicateContentAuditTask(
      { property: fixture.property, crawlRunId: crawl.id },
      { callClaude: async () => JSON.stringify(fixture.rows) },
    );

    expect(["Done", "Flagged"]).toContain(result.status);
    expect(result.output.rows).toHaveLength(2);
    expect(result.output.summary.exactDuplicateClusters).toBe(1);
    expect(result.output.summary.thinPageCount).toBe(1);
  });

  it("auto-crawls and detects duplicate content from just a bare domain/URL input", async () => {
    const repeatedBody = Array.from({ length: 65 }, () => "boutique oceanfront rooms and dining").join(" ");
    const pagesByUrl: Record<string, FetchPageResult> = {
      "https://autodup.example.com/": {
        url: "https://autodup.example.com/",
        finalUrl: "https://autodup.example.com/",
        statusCode: 200,
        redirectChain: [],
        html: `<html><head><title>Shared Site Title</title><meta name="description" content="Shared site description across pages" /></head><body><h1>Home</h1><p>${repeatedBody}</p><a href="/suites">Suites</a><a href="/thin">Thin</a></body></html>`,
        responseTimeMs: 20,
      },
      "https://autodup.example.com/suites": {
        url: "https://autodup.example.com/suites",
        finalUrl: "https://autodup.example.com/suites",
        statusCode: 200,
        redirectChain: [],
        html: `<html><head><title>Shared Site Title</title><meta name="description" content="Shared site description across pages" /></head><body><h1>Suites</h1><p>${repeatedBody}</p></body></html>`,
        responseTimeMs: 22,
      },
      "https://autodup.example.com/thin": {
        url: "https://autodup.example.com/thin",
        finalUrl: "https://autodup.example.com/thin",
        statusCode: 200,
        redirectChain: [],
        html: `<html><head><title>Short Utility Page</title><meta name="description" content="Unique thin meta summary." /></head><body><h1>Info</h1><p>Brief notice only.</p></body></html>`,
        responseTimeMs: 18,
      },
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = input.toString();
      if (u.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nAllow: /", { status: 200 });
      }
      if (u.endsWith("/sitemap.xml")) {
        return new Response("", { status: 404 });
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;

    try {
      const result = await runDuplicateContentAuditTask(
        { url: "autodup.example.com", forceRecrawl: true },
        {
          fetchPage: async (u) =>
            pagesByUrl[u] ?? {
              url: u,
              finalUrl: u,
              statusCode: 404,
              redirectChain: [],
              html: "",
              responseTimeMs: 10,
            },
        },
      );

      expect(["Done", "Flagged"]).toContain(result.status);
      expect(result.output.crawledUrl).toBe("https://autodup.example.com/");
      expect(result.output.summary.totalPages).toBe(3);
      expect(result.output.summary.duplicateTitleGroups).toBe(1);
      expect(result.output.summary.duplicateMetaGroups).toBe(1);
      expect(result.output.summary.thinPageCount).toBe(1);
      expect(result.output.rows.length).toBeGreaterThanOrEqual(2);
      expect(result.output.xlsxBase64.length).toBeGreaterThan(100);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
