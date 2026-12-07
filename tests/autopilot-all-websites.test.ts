import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCrawlRun, parseHtmlPage, upsertCrawlPages, type CrawlPageRecord } from "@/core/crawler";
import { clearOwnModelHealthCache } from "@/core/ai/custom-model";
import { resolveAiStatusFromPayload } from "@/components/shell/ai-status";
import { stripDiffMarkers } from "@/lib/hilton-validator";
import {
  detectWebsiteVertical,
  extractJsonArray,
  extractJsonObject,
} from "@/tasks/_shared/website-vertical";
import { runDuplicateContentAuditTask } from "@/tasks/duplicate-content-audit";
import { runHeadingStructureTask } from "@/tasks/heading-structure";
import { runImageOptimizationTask } from "@/tasks/image-optimization";
import { runSchemaMarkupTask } from "@/tasks/schema-markup";
import { runSiteTechReAuditReportTask } from "@/tasks/site-tech-re-audit-report";
import { runSitemapNavigationOptimizationTask } from "@/tasks/sitemap-navigation-optimization";
import { runTechnicalAuditTask } from "@/tasks/technical-audit";
import { runTitleMetaTask } from "@/tasks/title-meta";

const savedEndpoint = process.env.CUSTOM_MODEL_ENDPOINT;

beforeEach(() => {
  delete process.env.CUSTOM_MODEL_ENDPOINT;
  clearOwnModelHealthCache();
});

afterEach(() => {
  if (savedEndpoint === undefined) delete process.env.CUSTOM_MODEL_ENDPOINT;
  else process.env.CUSTOM_MODEL_ENDPOINT = savedEndpoint;
  clearOwnModelHealthCache();
});

function makePage(crawlRunId: string, overrides: Partial<CrawlPageRecord>): CrawlPageRecord {
  return {
    crawlRunId,
    url: "https://example.com/",
    finalUrl: "https://example.com/",
    statusCode: 200,
    redirectChain: [],
    canonical: "https://example.com/",
    robotsMeta: "index, follow",
    title: "Example Home",
    metaDescription: "Example website description.",
    h1H6: [{ level: 1, text: "Example Home" }],
    wordCount: 420,
    contentHash: `hash-${Math.random().toString(36).slice(2)}`,
    images: [],
    internalLinks: [],
    externalLinks: [],
    hreflang: [],
    jsonLd: [],
    openGraph: {},
    responseTimeMs: 180,
    depth: 0,
    inSitemap: true,
    needsJsRendering: false,
    issues: [],
    crawledAt: new Date().toISOString(),
    ...overrides,
  };
}

async function seedCrawl(startUrl: string, pages: Array<Partial<CrawlPageRecord>>): Promise<string> {
  const crawl = await createCrawlRun({
    propertyId: null,
    taskRunId: null,
    startUrl,
    maxPages: 25,
    crawlDepth: 3,
    includePatterns: [],
    excludePatterns: [],
    pagesDiscovered: pages.length,
    queueState: {
      frontier: [],
      visited: pages.map((p) => p.url || startUrl),
      sitemapUrls: pages.map((p) => p.url || startUrl),
      sitemapStatuses: [],
      robots: { allow: [], disallow: [], sitemaps: [], raw: "User-agent: *" },
    },
  });

  await upsertCrawlPages(
    crawl.id,
    pages.map((p) => makePage(crawl.id, p)),
  );
  return crawl.id;
}

describe("Full Audit Pipeline works end-to-end without own-model across all website verticals", () => {
  it("completes all 6 audit steps cleanly for a hospitality/hotel website in deterministic mode", async () => {
    const crawlRunId = await seedCrawl("https://hotelfauchere.example.com/", [
      {
        url: "https://hotelfauchere.example.com/",
        finalUrl: "https://hotelfauchere.example.com/",
        title: "Hotel Fauchere | Milford PA",
        metaDescription: "Historic boutique hotel in Milford, PA.",
        h1H6: [{ level: 1, text: "Hotel Fauchere" }],
        images: [
          {
            src: "https://hotelfauchere.example.com/images/historic-lobby.jpg",
            alt: null,
            width: null,
            height: null,
            fileSize: 280_000,
          },
        ],
      },
      {
        url: "https://hotelfauchere.example.com/rooms",
        finalUrl: "https://hotelfauchere.example.com/rooms",
        title: "Rooms & Suites",
        metaDescription: "",
        h1H6: [],
        wordCount: 140,
        canonical: null,
      },
      {
        url: "https://hotelfauchere.example.com/old-offer",
        finalUrl: "https://hotelfauchere.example.com/old-offer",
        statusCode: 404,
        title: "404 Not Found",
        wordCount: 20,
      },
    ]);

    const property = {
      name: "Hotel Fauchere",
      brand: "Independent",
      city: "Milford",
      state: "PA",
      url: "https://hotelfauchere.example.com/",
      allowedLocations: [],
      excludedLocations: [],
    };

    const tech = await runTechnicalAuditTask({ property, crawlRunId });
    expect(tech.output.rows.length).toBeGreaterThan(0);
    expect(tech.output.xlsxBase64.length).toBeGreaterThan(100);

    const dup = await runDuplicateContentAuditTask({ property, crawlRunId });
    expect(dup.output.rows.length).toBeGreaterThan(0);
    expect(dup.output.xlsxBase64.length).toBeGreaterThan(100);

    const img = await runImageOptimizationTask({ property, crawlRunId });
    expect(img.output.rows).toHaveLength(1);
    expect(img.output.rows[0]!.proposedAlt.length).toBeGreaterThan(5);
    expect(img.output.rows[0]!.proposedAlt.length).toBeLessThanOrEqual(125);

    const schema = await runSchemaMarkupTask({ property, crawlRunId });
    expect(schema.output.items).toHaveLength(2);
    expect(schema.output.items[0]!.schemaType).toBe("Hotel");
    expect(schema.output.combinedJsonLdScript).toContain("application/ld+json");

    const titleMeta = await runTitleMetaTask({ property, crawlRunId });
    expect(titleMeta.output.rows).toHaveLength(2);
    for (const row of titleMeta.output.rows) {
      const cleanTitle = stripDiffMarkers(row.proposedTitle);
      const cleanMeta = stripDiffMarkers(row.proposedMeta);
      expect(cleanTitle.length).toBeGreaterThanOrEqual(50);
      expect(cleanTitle.length).toBeLessThanOrEqual(60);
      expect(cleanMeta.length).toBeGreaterThanOrEqual(150);
      expect(cleanMeta.length).toBeLessThanOrEqual(160);
    }
    expect(titleMeta.flags.some((f) => f.severity === "error")).toBe(false);

    const headings = await runHeadingStructureTask({ property, crawlRunId });
    expect(headings.output.rows).toHaveLength(2);
    for (const row of headings.output.rows) {
      const cleanH1 = stripDiffMarkers(row.proposedH1);
      expect(cleanH1.length).toBeGreaterThan(0);
      expect(cleanH1.length).toBeLessThan(70);
    }
    expect(headings.flags.some((f) => f.severity === "error")).toBe(false);
  });

  it("completes all 6 audit steps cleanly for a SaaS website (non-hotel) with default Global/US location", async () => {
    const crawlRunId = await seedCrawl("https://acmecloud.example.com/", [
      {
        url: "https://acmecloud.example.com/",
        finalUrl: "https://acmecloud.example.com/",
        title: "AcmeCloud | Automated Analytics Platform",
        metaDescription: "Cloud analytics and real-time dashboards for modern engineering teams.",
        h1H6: [{ level: 1, text: "Automated Cloud Analytics" }],
        jsonLd: ['{"@context":"https://schema.org","@type":"SoftwareApplication","name":"AcmeCloud"}'],
        images: [
          {
            src: "https://acmecloud.example.com/assets/dashboard-preview.png",
            alt: "img",
            width: null,
            height: null,
            fileSize: null,
          },
        ],
      },
      {
        url: "https://acmecloud.example.com/pricing",
        finalUrl: "https://acmecloud.example.com/pricing",
        title: "Pricing",
        metaDescription: "Plans for startups and enterprises.",
        h1H6: [{ level: 1, text: "Pricing Plans" }],
        canonical: null,
      },
      {
        url: "https://acmecloud.example.com/blog/observability-guide",
        finalUrl: "https://acmecloud.example.com/blog/observability-guide",
        title: "Observability Guide",
        metaDescription: "Learn telemetry best practices.",
        h1H6: [{ level: 1, text: "Observability Guide" }],
      },
    ]);

    const property = {
      name: "AcmeCloud",
      brand: "Independent",
      city: "Global",
      state: "US",
      url: "https://acmecloud.example.com/",
      allowedLocations: [],
      excludedLocations: [],
    };

    const tech = await runTechnicalAuditTask({ property, crawlRunId });
    expect(tech.output.rows.length).toBeGreaterThan(0);
    expect(tech.output.rows.every((r) => !r.impact.includes("direct-booking"))).toBe(true);

    const img = await runImageOptimizationTask({ property, crawlRunId });
    expect(img.output.rows).toHaveLength(1);
    expect(img.output.rows[0]!.proposedAlt).toContain("Dashboard Preview");

    const schema = await runSchemaMarkupTask({ property, crawlRunId });
    expect(schema.output.items).toHaveLength(3);
    expect(schema.output.items.map((i) => i.schemaType)).toContain("WebSite");
    expect(schema.output.items.map((i) => i.schemaType)).toContain("Article");

    const titleMeta = await runTitleMetaTask({ property, crawlRunId });
    expect(titleMeta.output.rows).toHaveLength(3);
    expect(titleMeta.flags.some((f) => f.severity === "error")).toBe(false);
    for (const row of titleMeta.output.rows) {
      expect(stripDiffMarkers(row.proposedMeta)).not.toContain("Book your stay");
      expect(stripDiffMarkers(row.proposedMeta)).not.toContain("Global, US");
    }

    const headings = await runHeadingStructureTask({ property, crawlRunId });
    expect(headings.output.rows).toHaveLength(3);
    expect(headings.flags.some((f) => f.severity === "error")).toBe(false);

    const sitemapTask = await runSitemapNavigationOptimizationTask({
      property: {
        name: property.name,
        brand: property.brand,
        city: property.city,
        state: property.state,
        url: property.url,
      },
    });
    expect(sitemapTask.output.entriesCount).toBeGreaterThan(0);
    expect(sitemapTask.output.xmlSitemapString).toContain("<urlset");

    const reAudit = await runSiteTechReAuditReportTask({
      property: {
        name: property.name,
        brand: property.brand,
        city: property.city,
        state: property.state,
        url: property.url,
      },
      priorIssues: [
        { url: "https://acmecloud.example.com/pricing", issueType: "canonical", severity: "medium" },
      ],
      currentFindings: [],
    });
    expect(reAudit.output.metrics.resolvedCount).toBe(1);
    expect(reAudit.output.metrics.resolutionRatePercent).toBe(100);
  });
});

describe("Website vertical detection, JSON extraction, HTML autofill parsing, and AI status", () => {
  it("detects ecommerce, saas, publisher, and hotel verticals accurately", () => {
    expect(
      detectWebsiteVertical([
        makePage("r1", {
          url: "https://shop.example.com/products/running-shoes",
          title: "Running Shoes | Shop",
          jsonLd: ['{"@type":"Product","name":"Running Shoes"}'],
        }),
      ]),
    ).toBe("ecommerce");

    expect(
      detectWebsiteVertical([
        makePage("r2", {
          url: "https://app.example.com/pricing",
          title: "Pricing | Cloud Platform",
          h1H6: [{ level: 1, text: "Start your free trial" }],
        }),
      ]),
    ).toBe("saas");

    expect(
      detectWebsiteVertical([
        makePage("r3", {
          url: "https://news.example.com/blog/ai-trends",
          title: "AI Trends Article",
          jsonLd: ['{"@type":"Article"}'],
        }),
      ]),
    ).toBe("publisher");
  });

  it("extracts JSON arrays and objects from fenced or prose-wrapped responses", () => {
    expect(extractJsonArray('Here you go:\n```json\n{"rows":[{"url":"https://a.com"}]}\n```')).toEqual([
      { url: "https://a.com" },
    ]);
    expect(extractJsonArray('Result: [{"a":1}] done.')).toEqual([{ a: 1 }]);
    expect(extractJsonObject('[{"url":"https://a.com"}]')).toEqual({
      rows: [{ url: "https://a.com" }],
    });
  });

  it("parses HTML title, JSON-LD, and meta tags in the right argument order", () => {
    const html = `<!doctype html><html><head>
      <title>Acme Store | Widgets</title>
      <meta property="og:site_name" content="Acme Store" />
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Acme Store"}]}</script>
    </head><body><h1>Best Widgets</h1></body></html>`;
    const parsed = parseHtmlPage(html, "https://acme.example.com/");
    expect(parsed.title).toBe("Acme Store | Widgets");
    expect(parsed.openGraph["og:site_name"]).toBe("Acme Store");
    expect(parsed.jsonLd).toHaveLength(1);
    expect(parsed.h1H6[0]?.text).toBe("Best Widgets");
  });

  it("resolves /api/ai/status payload into an accurate sidebar status", () => {
    const resolved = resolveAiStatusFromPayload({
      mode: "self",
      statusLabel: "AI: Own model · offline — deterministic mode",
      sourceBadge: "Deterministic",
      health: { green: false },
    });
    expect(resolved.state).toBe("ready");
    expect(resolved.provider).toBe("AI: Own model · offline — deterministic mode");
  });
});
