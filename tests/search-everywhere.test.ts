import { describe, expect, it } from "vitest";
import { buildSearchEverywhereReport } from "@/core/search-everywhere";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types";

function makeAuditReport(overrides?: Partial<FullWebsiteAuditReport>): FullWebsiteAuditReport {
  return {
    id: "audit-se-test",
    targetUrl: "https://acme-saas.example.com/",
    domain: "acme-saas.example.com",
    createdAt: new Date().toISOString(),
    durationMs: 120,
    overallScore: 86,
    scores: {
      technical: 92,
      onPage: 88,
      headings: 90,
      images: 84,
      schema: 85,
      gsc: 0,
      aiVisibility: 82,
    },
    technicalHealth: {
      statusCode: 200,
      isHttps: true,
      sslValid: true,
      responseTimeMs: 420,
      server: "cloudflare",
      hasCompression: true,
      securityHeaders: {
        hasHsts: true,
        hasCsp: true,
        hasXFrameOptions: true,
        hasXContentTypeOptions: true,
      },
    },
    crawlability: {
      hasRobotsTxt: true,
      robotsTxtUrl: "https://acme-saas.example.com/robots.txt",
      isIndexable: true,
      hasNoindex: false,
      hasNofollow: false,
      canonicalUrl: "https://acme-saas.example.com/",
      isCanonicalSelfReferencing: true,
      discoveredSitemaps: ["https://acme-saas.example.com/sitemap.xml"],
      totalInternalLinksDiscovered: 14,
      totalExternalLinksDiscovered: 3,
    },
    onPage: {
      title: "Acme Cloud Analytics — Pricing & API Docs",
      titleLength: 43,
      titlePixelWidth: 420,
      isTitleBudgetCompliant: true,
      metaDescription: "Real-time cloud analytics SaaS platform with transparent pricing and SOC 2 compliance.",
      metaDescriptionLength: 86,
      isMetaBudgetCompliant: true,
      wordCount: 740,
      readingTimeMinutes: 4,
      primaryLanguage: "en",
      hasViewportTag: true,
    },
    headings: {
      totalHeadings: 8,
      h1Count: 1,
      h2Count: 4,
      h3Count: 3,
      h4Count: 0,
      h5Count: 0,
      h6Count: 0,
      hierarchyValid: true,
      issuesCount: 0,
      sampleH1: "Acme Cloud Analytics",
    },
    images: {
      totalImages: 4,
      missingAltCount: 0,
      oversizedCount: 0,
      unsizedCount: 0,
      legacyFormatCount: 0,
      lazyLoadedCount: 2,
      optimizationOpportunityBytes: 0,
    },
    searchConsole: {
      isConnected: false,
      siteUrl: "",
      periodDays: 28,
      totalClicks: 0,
      totalImpressions: 0,
      averageCtr: 0,
      averagePosition: 0,
      cannibalizationDetectedCount: 0,
      topQueries: [],
    },
    keywordsAndGaps: {
      totalTargetKeywords: 0,
      top10KeywordsCount: 0,
      top3KeywordsCount: 0,
      averageKeywordDifficulty: 0,
      contentGapsIdentified: 0,
      topOpportunities: [],
    },
    schemaValidation: {
      schemasDetected: ["SoftwareApplication", "FAQPage", "AggregateRating"],
      isValidJsonLd: true,
      validationErrorsCount: 0,
      missingRecommendedSchemas: [],
      richSnippetEligible: true,
    },
    aiGeoVisibility: {
      visibilityScore: 82,
      brandEntityClarity: 88,
      factDensityScore: 76,
      dataAvailable: false,
      methodology: "on-page-readiness-heuristic",
      engineBreakdown: {},
      estimatedCitationsAcrossEngines: {
        googleAiOverviews: 0,
        perplexity: 0,
        chatgptSearch: 0,
        claude: 0,
      },
      keyEntityStrengths: [],
      recommendations: [],
    },
    geoAudit: {
      url: "https://acme-saas.example.com/",
      domain: "acme-saas.example.com",
      capturedAt: new Date().toISOString(),
      version: "geo-audit/1.0.0",
      llmsTxt: {
        id: "llms_txt",
        label: "llms.txt",
        provenance: "measured",
        url: "https://acme-saas.example.com/llms.txt",
        status: "present",
        httpStatus: 200,
        score: 90,
        parsed: {
          title: "Acme Cloud",
          summary: "Acme Cloud documentation and API overview.",
          sectionCount: 3,
          linkCount: 6,
          bytes: 480,
        },
        checks: [],
      },
      aiCrawlers: {
        id: "ai_crawlers",
        label: "AI Crawlers",
        provenance: "measured",
        robotsUrl: "https://acme-saas.example.com/robots.txt",
        status: "present",
        bots: [],
        blockedBots: [],
        allowedBots: ["GPTBot", "ClaudeBot", "PerplexityBot"],
        unmentionedBots: [],
      },
      citability: {
        id: "citability",
        label: "Citability",
        provenance: "estimated",
        score: 84,
        formula: "citability-v1",
        version: "1.0",
        components: [],
      },
      drift: {
        id: "drift",
        label: "Drift",
        provenance: "unavailable",
        status: "no_baseline",
        failThreshold: 10,
        baselineCapturedAt: null,
        currentCapturedAt: new Date().toISOString(),
        scoreDelta: null,
        deltas: [],
        regressions: [],
      },
      issues: [],
      snapshot: {
        version: "geo-audit/1.0.0",
        url: "https://acme-saas.example.com/",
        domain: "acme-saas.example.com",
        capturedAt: new Date().toISOString(),
        citabilityScore: 84,
        citabilityComponents: {},
        llmsTxtStatus: "present",
        llmsTxtScore: 90,
        robotsStatus: "present",
        blockedBots: [],
        schemaTypes: ["SoftwareApplication", "FAQPage"],
        wordCount: 740,
        issueIds: [],
      },
      provenance: {
        measured: ["llmsTxt", "aiCrawlers"],
        estimated: ["citability"],
        unavailable: ["drift"],
      },
    },
    algorithmImpact: {
      potentiallyImpactedByRecentUpdates: false,
      recentRelevantUpdates: [],
      riskRating: "low",
    },
    actionPlan: [],
    dataProvenance: {
      measured: ["technicalHealth", "crawlability", "onPage", "headings", "images", "schemaValidation"],
      estimated: ["geoAudit.citability"],
      unavailable: ["searchConsole"],
      simulated: false,
      notes: [],
    },
    ...overrides,
  };
}

describe("core/search-everywhere — universal 5-pillar URL evaluator", () => {
  it("scores all 5 Search Everywhere pillars (25 signals) universally for SaaS and marks unmeasured GSC unavailable", () => {
    const html = `<!doctype html>
<html lang="en">
<head><title>Acme Cloud Analytics — Pricing & API Docs</title></head>
<body>
  <header><nav><a href="https://github.com/acme">GitHub</a><a href="https://linkedin.com/company/acme">LinkedIn</a></nav></header>
  <main>
    <article>
      <h1>Acme Cloud Analytics</h1>
      <h2>How does Acme Cloud query billion-row events?</h2>
      <p>Acme Cloud Analytics compiles SQL into vectorized columnar scans in under 200ms with 99.9% uptime across 2026 benchmarks according to our annual study.</p>
      <h2>What plans include API docs and SSO?</h2>
      <p>Every team workspace includes full REST and GraphQL API endpoints plus SAML single sign-on with zero seat minimums.</p>
      <ul><li>Vectorized engine</li><li>SOC 2 Type II</li></ul>
      <table><tr><th>Plan</th><th>Price</th></tr><tr><td>Pro</td><td>$49</td></tr></table>
      <details><summary>Is there a free trial?</summary><p>Yes, 14 days.</p></details>
      <button type="button">Start free trial</button>
    </article>
  </main>
</body>
</html>`;

    const result = buildSearchEverywhereReport({
      report: makeAuditReport(),
      html,
      durationMs: 95,
    });

    expect(result.vertical).toBe("saas");
    expect(result.verticalLabel).toBe("Software & SaaS");
    expect(result.pillars.map((p) => p.code)).toEqual(["SEO", "AEO", "GEO", "AIO", "SXO"]);
    expect(result.pillars.reduce((sum, p) => sum + p.signals.length, 0)).toBe(25);
    expect(result.overallScore).toBeGreaterThanOrEqual(75);

    const seoBacklinks = result.pillars[0]?.signals.find((s) => s.id === "seo-backlinks");
    expect(seoBacklinks?.provenance).toBe("unavailable");
    expect(seoBacklinks?.score).toBeNull();
  });

  it("adapts detection & recommendations cleanly for Ecommerce stores", () => {
    const ecomReport = makeAuditReport({
      targetUrl: "https://shop-goods.example.com/products/running-shoes",
      domain: "shop-goods.example.com",
      onPage: {
        title: "Running Shoes — Shop Online",
        titleLength: 28,
        titlePixelWidth: 260,
        isTitleBudgetCompliant: true,
        metaDescription: "Buy lightweight running shoes with free shipping.",
        metaDescriptionLength: 49,
        isMetaBudgetCompliant: true,
        wordCount: 380,
        readingTimeMinutes: 2,
        primaryLanguage: "en",
        hasViewportTag: true,
      },
      schemaValidation: {
        schemasDetected: ["Product", "Offer"],
        isValidJsonLd: true,
        validationErrorsCount: 0,
        missingRecommendedSchemas: [],
        richSnippetEligible: true,
      },
    });

    const result = buildSearchEverywhereReport({
      report: ecomReport,
      html: `<main><h1>Running Shoes</h1><button>Add to cart</button></main>`,
      durationMs: 60,
    });

    expect(result.vertical).toBe("ecommerce");
    expect(result.pillars).toHaveLength(5);
    expect(result.topActions.length).toBeGreaterThan(0);
  });
});
