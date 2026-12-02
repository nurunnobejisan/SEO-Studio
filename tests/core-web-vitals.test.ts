import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { VitalsBar } from "../src/components/data/VitalsBar";
import { buildLocalCoreWebVitals, resolveCoreWebVitals } from "../src/core/full-audit/cwv";
import { runFullWebsiteAudit } from "../src/core/full-audit/audit-runner";
import type { FullWebsiteAuditReport } from "../src/core/full-audit/types";
import { buildCoreWebVitals, buildMeasuredVitals } from "../src/lib/audit-view-model";

describe("Core Web Vitals Desktop vs Mobile payloads", () => {
  it("computes distinct Desktop and 4G Mobile heuristic models with valid shares and labels", () => {
    const cwv = buildLocalCoreWebVitals({
      responseTimeMs: 426,
      hasCompression: true,
      totalImages: 214,
      unsizedCount: 18,
      oversizedCount: 0,
      legacyFormatCount: 12,
      scriptCount: 9,
      wordCount: 1400,
      hasViewportTag: true,
    });

    expect(cwv.provenance).toBe("estimated");
    expect(cwv.source).toBe("local-heuristic");
    expect(cwv.desktop.metrics).toHaveLength(3);
    expect(cwv.mobile.metrics).toHaveLength(3);

    for (let i = 0; i < 3; i += 1) {
      const d = cwv.desktop.metrics[i]!;
      const m = cwv.mobile.metrics[i]!;
      expect(d.goodPct + d.needsWorkPct + d.poorPct).toBe(100);
      expect(m.goodPct + m.needsWorkPct + m.poorPct).toBe(100);
      expect(m.goodPct).toBeLessThan(d.goodPct);
      expect(m.poorPct).toBeGreaterThan(d.poorPct);
      expect(m.measuredValue).not.toBe(d.measuredValue);
    }

    expect(cwv.desktop.metrics[0]?.measuredValue).toBe("426 ms TTFB · Desktop");
    expect(cwv.desktop.metrics[1]?.measuredValue).toBe("Compressed · Desktop");
    expect(cwv.desktop.metrics[2]?.measuredValue).toBe("214 imgs · Desktop");

    expect(cwv.mobile.metrics[0]?.measuredValue).toMatch(/^\d+\.\ds est\. · 4G Mobile$/);
    expect(cwv.mobile.metrics[1]?.measuredValue).toMatch(/ms \(4×\) · Mobile CPU$/);
    expect(cwv.mobile.metrics[2]?.measuredValue).toBe("214 imgs · Mobile viewport");
  });

  it("queries PSI desktop & mobile in parallel and returns Measured CrUX data when available", async () => {
    const fetcher = vi.fn(async (_url: string, strategy: "desktop" | "mobile") => {
      const isDesktop = strategy === "desktop";
      return {
        loadingExperience: {
          metrics: {
            LARGEST_CONTENTFUL_PAINT_MS: {
              percentile: isDesktop ? 1800 : 3200,
              distributions: isDesktop
                ? [{ proportion: 0.78 }, { proportion: 0.16 }, { proportion: 0.06 }]
                : [{ proportion: 0.46 }, { proportion: 0.34 }, { proportion: 0.2 }],
            },
            INTERACTION_TO_NEXT_PAINT: {
              percentile: isDesktop ? 110 : 260,
              distributions: isDesktop
                ? [{ proportion: 0.88 }, { proportion: 0.09 }, { proportion: 0.03 }]
                : [{ proportion: 0.54 }, { proportion: 0.3 }, { proportion: 0.16 }],
            },
            CUMULATIVE_LAYOUT_SHIFT_SCORE: {
              percentile: isDesktop ? 5 : 14,
              distributions: isDesktop
                ? [{ proportion: 0.91 }, { proportion: 0.07 }, { proportion: 0.02 }]
                : [{ proportion: 0.69 }, { proportion: 0.2 }, { proportion: 0.11 }],
            },
          },
        },
      };
    });

    const report = await runFullWebsiteAudit({
      targetUrl: "https://example.com",
      includeGsc: false,
      includeGeo: false,
      psiFetcher: fetcher,
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledWith("https://example.com/", "desktop");
    expect(fetcher).toHaveBeenCalledWith("https://example.com/", "mobile");

    expect(report.coreWebVitals?.provenance).toBe("measured");
    expect(report.coreWebVitals?.source).toBe("crux-psi");
    expect(report.coreWebVitals?.desktop.metrics[0]).toMatchObject({
      label: "LCP",
      goodPct: 78,
      needsWorkPct: 16,
      poorPct: 6,
      measuredValue: "1.8s p75",
    });
    expect(report.coreWebVitals?.mobile.metrics[0]).toMatchObject({
      label: "LCP",
      goodPct: 46,
      needsWorkPct: 34,
      poorPct: 20,
      measuredValue: "3.2s p75",
    });
  });

  it("falls back to distinct Estimated local heuristics when PSI fails or has no CrUX metrics", async () => {
    const cwv = await resolveCoreWebVitals({
      targetUrl: "https://example.com/",
      offline: false,
      psiFetcher: async (_url, strategy) => {
        if (strategy === "mobile") throw new Error("timeout");
        return {};
      },
      localInput: {
        responseTimeMs: 240,
        hasCompression: false,
        totalImages: 15,
        unsizedCount: 4,
        oversizedCount: 0,
        legacyFormatCount: 6,
        scriptCount: 5,
        wordCount: 500,
        hasViewportTag: true,
      },
    });

    expect(cwv.provenance).toBe("estimated");
    expect(cwv.desktop.metrics[1]?.measuredValue).toBe("Uncompressed · Desktop");
    expect(cwv.mobile.metrics[0]?.goodPct).toBeLessThan(cwv.desktop.metrics[0]!.goodPct);
  });

  it("synthesizes distinct device models for legacy cached audit reports without coreWebVitals", () => {
    const legacy = {
      id: "legacy-1",
      targetUrl: "https://example.com",
      domain: "example.com",
      createdAt: "2026-11-01T00:00:00.000Z",
      durationMs: 300,
      overallScore: 80,
      scores: { technical: 80, onPage: 80, headings: 80, images: 80, schema: 80, gsc: 0, aiVisibility: 0 },
      technicalHealth: {
        statusCode: 200,
        isHttps: true,
        sslValid: true,
        responseTimeMs: 310,
        server: "nginx",
        hasCompression: true,
        securityHeaders: { hasHsts: true, hasCsp: false, hasXFrameOptions: true, hasXContentTypeOptions: true },
      },
      crawlability: {
        hasRobotsTxt: true,
        robotsTxtUrl: "https://example.com/robots.txt",
        isIndexable: true,
        hasNoindex: false,
        hasNofollow: false,
        canonicalUrl: "https://example.com/",
        isCanonicalSelfReferencing: true,
        discoveredSitemaps: [],
        totalInternalLinksDiscovered: 4,
        totalExternalLinksDiscovered: 1,
      },
      onPage: {
        title: "Example",
        titleLength: 7,
        titlePixelWidth: 60,
        isTitleBudgetCompliant: false,
        metaDescription: "Desc",
        metaDescriptionLength: 4,
        isMetaBudgetCompliant: false,
        wordCount: 350,
        readingTimeMinutes: 2,
        primaryLanguage: "en",
        hasViewportTag: true,
      },
      headings: {
        totalHeadings: 2,
        h1Count: 1,
        h2Count: 1,
        h3Count: 0,
        h4Count: 0,
        h5Count: 0,
        h6Count: 0,
        hierarchyValid: true,
        issuesCount: 0,
        sampleH1: "Example",
      },
      images: {
        totalImages: 12,
        missingAltCount: 0,
        oversizedCount: 0,
        legacyFormatCount: 3,
        lazyLoadedCount: 4,
        optimizationOpportunityBytes: 0,
      },
      searchConsole: {
        isConnected: false,
        siteUrl: "sc-domain:example.com",
        periodDays: 0,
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
        schemasDetected: [],
        isValidJsonLd: false,
        validationErrorsCount: 0,
        missingRecommendedSchemas: [],
        richSnippetEligible: false,
      },
      aiGeoVisibility: {
        visibilityScore: 0,
        brandEntityClarity: 0,
        factDensityScore: 0,
        dataAvailable: false,
        methodology: "heuristic",
        engineBreakdown: {},
        estimatedCitationsAcrossEngines: { googleAiOverviews: 0, perplexity: 0, chatgptSearch: 0, claude: 0 },
        keyEntityStrengths: [],
        recommendations: [],
      },
      algorithmImpact: {
        potentiallyImpactedByRecentUpdates: false,
        recentRelevantUpdates: [],
        riskRating: "low",
      },
      actionPlan: [],
      dataProvenance: { measured: [], estimated: [], unavailable: [], simulated: false, notes: [] },
    } satisfies FullWebsiteAuditReport;

    const cwv = buildCoreWebVitals(legacy);
    expect(cwv).toBeDefined();
    expect(cwv!.provenance).toBe("estimated");
    expect(buildMeasuredVitals(legacy, "desktop")?.[0]?.measuredValue).toBe("310 ms TTFB · Desktop");
    expect(buildMeasuredVitals(legacy, "mobile")?.[0]?.measuredValue).toMatch(/4G Mobile$/);
  });

  it("renders VitalsBar with Estimated badge, hover tooltips, smooth bar transitions, and activeDevice state", () => {
    const cwv = buildLocalCoreWebVitals({
      responseTimeMs: 426,
      hasCompression: true,
      totalImages: 214,
      unsizedCount: 18,
      oversizedCount: 0,
      legacyFormatCount: 12,
      scriptCount: 9,
      wordCount: 1400,
      hasViewportTag: true,
    });
    const html = renderToStaticMarkup(createElement(VitalsBar, { coreWebVitals: cwv }));
    expect(html).toContain("Estimated");
    expect(html).toContain("426 ms TTFB · Desktop");
    expect(html).toContain("Compressed · Desktop");
    expect(html).toContain("214 imgs · Desktop");
    expect(html).toContain("transition-all duration-300");
    expect(html).toContain("Needs improvement:");
    expect(html).toContain('aria-pressed="true"');

    const vitalsSource = readFileSync(
      path.join(process.cwd(), "src/components/data/VitalsBar.tsx"),
      "utf8",
    );
    expect(vitalsSource).toContain("activeDevice");
    expect(vitalsSource).toContain("coreWebVitals?.[activeDevice]");
  });
});
