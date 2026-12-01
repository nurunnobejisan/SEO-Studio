import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createCrawlRun, upsertCrawlPages, type CrawlPageRecord } from "@/core/crawler";
import { runTechnicalAuditTask } from "./index";
import { assessCanonicalConsistency, detectDeterministicTechnicalFindings } from "./prompt";
import { validateTechnicalAuditRows } from "./validator";

const FIXTURE_PATH = path.resolve(__dirname, "../../../tests/fixtures/technical-audit.json");
const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf-8")) as {
  property: { name: string; brand: string; city: string; state: string; url: string };
  rows: unknown[];
};

function makePage(overrides: Partial<CrawlPageRecord>): CrawlPageRecord {
  return {
    crawlRunId: "run-1",
    url: "https://harborview.example.com/",
    finalUrl: "https://harborview.example.com/",
    statusCode: 200,
    redirectChain: [],
    canonical: "https://harborview.example.com/",
    robotsMeta: null,
    title: "The Harborview Hotel",
    metaDescription: "Luxury stay in Charleston",
    h1H6: [{ level: 1, text: "The Harborview Hotel" }],
    wordCount: 450,
    contentHash: "hash-home",
    images: [],
    internalLinks: [],
    externalLinks: [],
    hreflang: [],
    jsonLd: [],
    openGraph: {},
    responseTimeMs: 210,
    depth: 0,
    inSitemap: true,
    needsJsRendering: false,
    issues: [],
    crawledAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("tasks/technical-audit", () => {
  it("detects 404s, missing canonicals, slow responses, and JS-rendered pages deterministically", async () => {
    const crawl = await createCrawlRun({
      propertyId: null,
      taskRunId: null,
      startUrl: "https://harborview.example.com",
      maxPages: 10,
      crawlDepth: 2,
      includePatterns: [],
      excludePatterns: [],
      queueState: {
        frontier: [],
        visited: [],
        sitemapUrls: [],
        sitemapStatuses: [],
        robots: { allow: [], disallow: [], sitemaps: [], raw: "User-agent: *" },
      },
      pagesDiscovered: 2,
    });

    const pages = [
      makePage({
        crawlRunId: crawl.id,
        url: "https://harborview.example.com/old-packages",
        finalUrl: "https://harborview.example.com/old-packages",
        statusCode: 404,
      }),
      makePage({
        crawlRunId: crawl.id,
        url: "https://harborview.example.com/rooms",
        finalUrl: "https://harborview.example.com/rooms",
        canonical: null,
        needsJsRendering: true,
        responseTimeMs: 2200,
      }),
    ];

    const { findings, summary } = detectDeterministicTechnicalFindings(crawl, pages);
    expect(summary.brokenCount).toBe(1);
    expect(summary.missingCanonicalCount).toBe(1);
    expect(summary.jsRenderedCount).toBe(1);
    expect(summary.slowPagesCount).toBe(1);
    expect(findings.some((f) => f.category === "broken-link")).toBe(true);
  });

  it("rejects ungrounded URLs in validator", () => {
    const outcome = validateTechnicalAuditRows({
      draft: [
        {
          url: "https://harborview.example.com/hallucinated",
          category: "broken-link",
          severity: "high",
          issue: "404",
          recommendation: "Fix",
          owner: "Dev",
          impact: "High",
        },
      ],
      findings: [],
      allowedUrls: new Set(["https://harborview.example.com/rooms"]),
    });
    expect(outcome.valid).toBe(false);
  });

  it("runs full technical-audit pipeline end-to-end with fixture", async () => {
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
        robots: { allow: [], disallow: [], sitemaps: [], raw: "User-agent: *" },
      },
      pagesDiscovered: 2,
    });

    await upsertCrawlPages(crawl.id, [
      makePage({
        crawlRunId: crawl.id,
        url: "https://harborview.example.com/old-packages",
        finalUrl: "https://harborview.example.com/old-packages",
        statusCode: 404,
      }),
      makePage({
        crawlRunId: crawl.id,
        url: "https://harborview.example.com/rooms",
        finalUrl: "https://harborview.example.com/rooms",
        canonical: null,
      }),
    ]);

    const result = await runTechnicalAuditTask(
      { property: fixture.property, crawlRunId: crawl.id },
      { callClaude: async () => JSON.stringify(fixture.rows) },
    );

    expect(["Done", "Flagged"]).toContain(result.status);
    expect(result.output.rows).toHaveLength(2);
    expect(result.output.summary.brokenCount).toBe(1);
    expect(result.output.xlsxBase64.length).toBeGreaterThan(100);
  });
});

/** Mocked HTTP-response fixtures: no live network calls in these tests. */
function pageFromMockedResponse(response: {
  url: string;
  statusCode: number;
  finalUrl: string;
  canonical: string | null;
}): CrawlPageRecord {
  return makePage({
    url: response.url,
    finalUrl: response.finalUrl,
    statusCode: response.statusCode,
    canonical: response.canonical,
  });
}

describe("tasks/technical-audit canonical consistency", () => {
  const url = "https://harborview.example.com/rooms";

  it("reports a measured mismatch when the canonical targets a different URL", () => {
    const page = pageFromMockedResponse({
      url,
      statusCode: 200,
      finalUrl: url,
      canonical: "https://harborview.example.com/suites",
    });
    const assessment = assessCanonicalConsistency(page);
    expect(assessment).toMatchObject({
      url,
      status: "mismatch",
      provenance: "measured",
      expectedCanonical: "https://harborview.example.com/rooms/",
      effectiveCanonical: "https://harborview.example.com/suites/",
    });
    expect(assessment.reason).toContain("differs from the normalised expected canonical");
  });

  it("treats equivalent normalised URLs as consistent without a new finding", async () => {
    const page = pageFromMockedResponse({
      url,
      statusCode: 200,
      finalUrl: url,
      canonical: `${url}/`,
    });
    const assessment = assessCanonicalConsistency(page);
    expect(assessment.status).toBe("consistent");
    expect(assessment.provenance).toBe("measured");
    expect(assessment.expectedCanonical).toBe(assessment.effectiveCanonical);

    const crawl = await createCrawlRun({
      propertyId: null,
      taskRunId: null,
      startUrl: "https://harborview.example.com",
      maxPages: 10,
      crawlDepth: 2,
      includePatterns: [],
      excludePatterns: [],
      queueState: {
        frontier: [],
        visited: [],
        sitemapUrls: [],
        sitemapStatuses: [],
        robots: { allow: [], disallow: [], sitemaps: [], raw: "User-agent: *" },
      },
      pagesDiscovered: 1,
    });
    const { findings, summary } = detectDeterministicTechnicalFindings(crawl, [page]);
    expect(summary.canonicalMismatchCount).toBe(0);
    expect(findings.filter((f) => f.detail.startsWith("Canonical consistency"))).toEqual([]);
  });

  it("returns unavailable, not a zero score, when the HTTP response was not measured", () => {
    const page = pageFromMockedResponse({ url, statusCode: 404, finalUrl: url, canonical: null });
    const assessment = assessCanonicalConsistency(page);
    expect(assessment.status).toBe("unavailable");
    expect(assessment.provenance).toBe("unavailable");
    expect(assessment.expectedCanonical).toBeNull();
    expect(assessment.reason).toContain("HTTP status 404");
    expect(assessment).not.toHaveProperty("score");
  });

  it("adds a grounded measured finding and counts unavailable pages additively", async () => {
    const crawl = await createCrawlRun({
      propertyId: null,
      taskRunId: null,
      startUrl: "https://harborview.example.com",
      maxPages: 10,
      crawlDepth: 2,
      includePatterns: [],
      excludePatterns: [],
      queueState: {
        frontier: [],
        visited: [],
        sitemapUrls: [],
        sitemapStatuses: [],
        robots: { allow: [], disallow: [], sitemaps: [], raw: "User-agent: *" },
      },
      pagesDiscovered: 3,
    });
    const pages = [
      pageFromMockedResponse({
        url,
        statusCode: 200,
        finalUrl: url,
        canonical: "https://harborview.example.com/suites",
      }),
      pageFromMockedResponse({
        url: "https://harborview.example.com/gone",
        statusCode: 0,
        finalUrl: "https://harborview.example.com/gone",
        canonical: null,
      }),
    ].map((page) => ({ ...page, crawlRunId: crawl.id }));

    const { findings, summary } = detectDeterministicTechnicalFindings(crawl, pages);
    const consistencyFinding = findings.find((f) => f.detail.startsWith("Canonical consistency"));
    expect(consistencyFinding).toMatchObject({
      url,
      category: "canonical",
      provenance: "measured",
    });
    expect(findings.every((f) => f.url === url || f.url === "https://harborview.example.com/gone" || f.url === "site-wide")).toBe(true);
    expect(summary.canonicalMismatchCount).toBe(1);
    expect(summary.canonicalUnavailableCount).toBe(1);
    expect(summary.brokenCount).toBe(1);
  });
});
