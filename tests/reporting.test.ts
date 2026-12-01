import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { PDF_EXPORT_FOOTER, PDF_EXPORT_HEADER } from "../src/config/brand";
import type { FullWebsiteAuditReport } from "../src/core/full-audit/types";
import { auditReportSchema } from "../src/core/reporting";
import { PROVENANCE_LEGEND } from "../src/core/reporting/provenance";
import { auditReportFileName } from "../src/core/reporting";
import { buildAuditCsvReport } from "../src/core/reporting/csv-report";
import { buildAuditHtmlReport } from "../src/core/reporting/html-report";
import { buildAuditPdfReport } from "../src/core/reporting/pdf-report";
import { buildAuditPptxReport } from "../src/core/reporting/pptx-report";

function makeReport(overrides: Partial<FullWebsiteAuditReport> = {}): FullWebsiteAuditReport {
  const base: FullWebsiteAuditReport = {
    id: "audit_test_001",
    targetUrl: "https://example.com/",
    domain: "example.com",
    createdAt: "2026-11-25T12:00:00.000Z",
    durationMs: 1234,
    overallScore: 71,
    scores: {
      technical: 80,
      onPage: 70,
      headings: 60,
      images: 90,
      schema: 75,
      gsc: 0,
      aiVisibility: 55,
    },
    technicalHealth: {
      statusCode: 200,
      isHttps: true,
      sslValid: true,
      responseTimeMs: 180,
      server: "nginx",
      hasCompression: true,
      securityHeaders: {
        hasHsts: true,
        hasCsp: false,
        hasXFrameOptions: true,
        hasXContentTypeOptions: true,
      },
    },
    crawlability: {
      hasRobotsTxt: true,
      robotsTxtUrl: "https://example.com/robots.txt",
      isIndexable: true,
      hasNoindex: false,
      hasNofollow: false,
      canonicalUrl: "https://example.com/",
      isCanonicalSelfReferencing: true,
      discoveredSitemaps: ["https://example.com/sitemap.xml"],
      totalInternalLinksDiscovered: 12,
      totalExternalLinksDiscovered: 3,
    },
    onPage: {
      title: "Example <Domain>, a \"test\" & demo",
      titleLength: 34,
      titlePixelWidth: 260,
      isTitleBudgetCompliant: true,
      metaDescription: "A short description, with commas.",
      metaDescriptionLength: 35,
      isMetaBudgetCompliant: true,
      wordCount: 420,
      readingTimeMinutes: 2,
      primaryLanguage: "en",
      hasViewportTag: true,
    },
    headings: {
      totalHeadings: 8,
      h1Count: 1,
      h2Count: 3,
      h3Count: 4,
      h4Count: 0,
      h5Count: 0,
      h6Count: 0,
      hierarchyValid: true,
      issuesCount: 0,
      sampleH1: "Example Domain",
    },
    images: {
      totalImages: 4,
      missingAltCount: 1,
      oversizedCount: 0,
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
      schemasDetected: ["WebSite"],
      isValidJsonLd: true,
      validationErrorsCount: 0,
      missingRecommendedSchemas: ["Organization"],
      richSnippetEligible: true,
    },
    aiGeoVisibility: {
      visibilityScore: 55,
      brandEntityClarity: 60,
      factDensityScore: 50,
      dataAvailable: false,
      methodology: "On-page heuristic only; no AI engine was queried.",
      engineBreakdown: {},
      estimatedCitationsAcrossEngines: {
        googleAiOverviews: 0,
        perplexity: 0,
        chatgptSearch: 0,
        claude: 0,
      },
      keyEntityStrengths: [],
      recommendations: ["Add concise answer summaries below H2s."],
    },
    algorithmImpact: {
      potentiallyImpactedByRecentUpdates: false,
      recentRelevantUpdates: [],
      riskRating: "low",
    },
    actionPlan: [
      {
        id: "iss_meta",
        priority: "P1",
        category: "images",
        title: "Add missing alt text",
        description: "One image has no alt attribute.",
        impact: "Accessibility and image search visibility",
        effort: "low",
        affectedUrlsCount: 1,
        remediationGuide: "Describe the image in the alt attribute.",
      },
    ],
    dataProvenance: {
      measured: ["Technical health", "On-page SEO"],
      estimated: ["AI / GEO readiness"],
      unavailable: ["Search Console", "Keyword volumes"],
      simulated: false,
      notes: ["Set ALLOW_SIMULATED_DATA only for local demos."],
    },
  };

  return {
    ...base,
    ...overrides,
    scores: { ...base.scores, ...(overrides.scores ?? {}) },
    dataProvenance: { ...base.dataProvenance, ...(overrides.dataProvenance ?? {}) },
  };
}

describe("audit report schema", () => {
  it("accepts a complete report", () => {
    expect(auditReportSchema.safeParse(makeReport()).success).toBe(true);
  });

  it("rejects a report with a missing nested section", () => {
    const report = makeReport();
    const broken = { ...report, headings: undefined };
    expect(auditReportSchema.safeParse(broken).success).toBe(false);
  });

  it("rejects an unknown priority", () => {
    const report = makeReport();
    const broken = {
      ...report,
      actionPlan: [{ ...report.actionPlan[0], priority: "P9" }],
    };
    expect(auditReportSchema.safeParse(broken).success).toBe(false);
  });
});

describe("HTML report", () => {
  it("renders a standalone document and escapes page content", () => {
    const html = buildAuditHtmlReport(makeReport());
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("SEO &amp; GEO Audit — example.com");
    expect(html).toContain("Example &lt;Domain&gt;, a &quot;test&quot; &amp; demo");
    expect(html).not.toContain("Example <Domain>");
    expect(html).toContain("Not available — connect Google Search Console credentials");
    expect(html).toContain("@media print");
  });

  it("warns when simulated data was enabled", () => {
    const html = buildAuditHtmlReport(
      makeReport({ dataProvenance: { ...makeReport().dataProvenance, simulated: true } }),
    );
    expect(html).toContain("Simulated data enabled");
  });
});

describe("CSV report", () => {
  it("quotes commas, quotes and newlines", () => {
    const csv = buildAuditCsvReport(makeReport());
    expect(csv.split("\n")[0]).toBe("section,metric,value");
    expect(csv).toContain('"Example <Domain>, a ""test"" & demo"');
    expect(csv).toContain("not available - Search Console not connected");
    expect(csv).toContain("P1");
  });
});

describe("PDF report", () => {
  it("produces a valid PDF with xref and the report title", () => {
    const pdf = buildAuditPdfReport(makeReport());
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("SEO & GEO Audit Report");
    expect(text).toContain("Report audit_test_001");
    expect(text).toMatch(/startxref\n\d+\n%%EOF/);
    const size = Number(/\/Size (\d+)/.exec(text)?.[1]);
    expect(size).toBeGreaterThan(4);
  });
});

describe("PPTX report", () => {
  it("produces a readable OOXML package", async () => {
    const buffer = await buildAuditPptxReport(makeReport());
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files);
    expect(names).toContain("[Content_Types].xml");
    expect(names).toContain("ppt/presentation.xml");
    expect(names.filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).length).toBeGreaterThan(3);
  });

  it("labels the GEO slide provenance when no AI engine was queried", async () => {
    const zip = await JSZip.loadAsync(await buildAuditPptxReport(makeReport()));
    const geoSlide = await zip.file("ppt/slides/slide6.xml")?.async("string");
    expect(geoSlide).toContain("AI visibility / GEO readiness");
    expect(geoSlide).toContain("Provenance");
    expect(geoSlide).toContain("unavailable — no AI engine queried (on-page heuristic only)");
  });

  it("labels provider-derived GEO figures as estimated, never measured", async () => {
    const base = makeReport();
    const zip = await JSZip.loadAsync(
      await buildAuditPptxReport({
        ...base,
        aiGeoVisibility: { ...base.aiGeoVisibility, dataAvailable: true },
      }),
    );
    const geoSlide = await zip.file("ppt/slides/slide6.xml")?.async("string");
    expect(geoSlide).toContain("estimated — AI-citation figures are provider estimates, not a measured citation count");
    expect(geoSlide).not.toContain("unavailable — no AI engine queried (on-page heuristic only)");
  });
});

describe("report file names", () => {
  it("sanitizes the domain and uses the right extension", () => {
    expect(auditReportFileName("example.com", "pdf", "2026-11-25T00:00:00.000Z")).toBe(
      "seo-studio-audit-example.com-2026-11-25.pdf",
    );
    expect(auditReportFileName("weird/domain?x=1", "pptx", "2026-01-02T00:00:00.000Z")).toBe(
      "seo-studio-audit-weird-domain-x-1-2026-01-02.pptx",
    );
  });
});

// Guard against accidental regression: the package must be installable from a
// clean checkout, so the PPTX writer needs its dependency in package.json.
it("declares pptxgenjs as a direct dependency", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  expect(pkg.dependencies.pptxgenjs).toBeTruthy();
});

function makeGeoAudit(): NonNullable<FullWebsiteAuditReport["geoAudit"]> {
  return {
    url: "https://example.com/",
    domain: "example.com",
    capturedAt: "2026-11-25T12:00:00.000Z",
    version: "geo-v1",
    llmsTxt: {
      id: "llms_txt",
      label: "llms.txt",
      provenance: "measured",
      url: "https://example.com/llms.txt",
      status: "present",
      httpStatus: 200,
      score: 88,
      checks: [{ id: "title", label: "Has title", pass: true, detail: "Present" }],
      parsed: { title: "Example", summary: "Demo", sectionCount: 3, linkCount: 4, bytes: 500 },
    },
    aiCrawlers: {
      id: "ai_crawlers",
      label: "AI crawlers",
      provenance: "measured",
      robotsUrl: "https://example.com/robots.txt",
      status: "present",
      bots: [{ bot: "GPTBot", status: "blocked", matchedRule: "Disallow: /", matchedGroup: "*" }],
      blockedBots: ["GPTBot"],
      allowedBots: ["ClaudeBot"],
      unmentionedBots: ["PerplexityBot"],
    },
    citability: {
      id: "citability",
      label: "Citability",
      score: 72,
      provenance: "estimated",
      formula: "weighted inputs",
      components: [
        {
          id: "structured_data",
          label: "Structured data",
          weight: 0.2,
          score: 80,
          provenance: "measured",
          inputs: { count: 2 },
          notes: [],
        },
      ],
      version: "v2",
    },
    drift: {
      id: "drift",
      label: "Drift",
      provenance: "estimated",
      status: "no_baseline",
      failThreshold: 10,
      baselineCapturedAt: null,
      currentCapturedAt: "2026-11-25T12:00:00.000Z",
      scoreDelta: null,
      deltas: [],
      regressions: [],
    },
    issues: [
      {
        id: "geo_llms",
        severity: "medium",
        title: "Check llms.txt",
        description: "llms.txt is present.",
        remediation: "Keep it current.",
      },
    ],
    snapshot: {
      version: "v1",
      url: "https://example.com/",
      domain: "example.com",
      capturedAt: "2026-11-25T12:00:00.000Z",
      citabilityScore: 72,
      citabilityComponents: { structured_data: 80 },
      llmsTxtStatus: "present",
      llmsTxtScore: 88,
      robotsStatus: "present",
      blockedBots: ["GPTBot"],
      schemaTypes: ["WebSite"],
      wordCount: 420,
      issueIds: ["geo_llms"],
    },
    provenance: { measured: ["llms.txt"], estimated: ["citability"], unavailable: [] },
  };
}

describe("issue #27 — audit export hardening", () => {
  it("accepts and preserves the optional geoAudit section", () => {
    const parsed = auditReportSchema.safeParse(makeReport({ geoAudit: makeGeoAudit() }));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.geoAudit?.citability.score).toBe(72);
    expect(parsed.data.geoAudit?.llmsTxt.status).toBe("present");
    expect(parsed.data.geoAudit?.aiCrawlers.blockedBots).toEqual(["GPTBot"]);
  });

  it("still rejects a malformed geoAudit payload", () => {
    const geo = makeGeoAudit();
    const payload: unknown = {
      ...makeReport(),
      geoAudit: { ...geo, citability: { ...geo.citability, id: "not_citability" } },
    };
    expect(auditReportSchema.safeParse(payload).success).toBe(false);
  });

  it("keeps CSV quoting and filename sanitisation while adding legend and simulated warning", () => {
    const base = makeReport();
    const csv = buildAuditCsvReport(
      makeReport({
        geoAudit: makeGeoAudit(),
        dataProvenance: { ...base.dataProvenance, simulated: true },
      }),
    );
    expect(csv.split("\n")[0]).toBe("section,metric,value");
    expect(csv).toContain('"Example <Domain>, a ""test"" & demo"');
    expect(csv).toContain(`Provenance.legend,measured,${PROVENANCE_LEGEND.measured}`);
    expect(csv).toContain("Provenance.warning,simulated,WARNING: simulated demo data");
    expect(csv).toContain("GeoAudit.estimated,Citability,72/100 - weighted inputs");
    expect(auditReportFileName("weird/domain?x=1", "pptx", "2026-01-02T00:00:00.000Z")).toBe(
      "seo-studio-audit-weird-domain-x-1-2026-01-02.pptx",
    );
  });

  it("adds a branded PDF header/footer without changing the document structure", () => {
    const pdf = buildAuditPdfReport(makeReport({ geoAudit: makeGeoAudit() }));
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("SEO & GEO Audit Report");
    expect(text).toContain("Report audit_test_001");
    expect(text).toMatch(/startxref\n\d+\n%%EOF/);
    expect(Number(/\/Size (\d+)/.exec(text)?.[1])).toBeGreaterThan(4);
    expect(text).toContain(PDF_EXPORT_HEADER);
    expect(text).toContain(PDF_EXPORT_FOOTER);
    expect(text).toContain("Provenance legend");
    expect(text).toContain("Citability: 72/100");
  });

  it("renders the provenance legend and deterministic GEO rows in HTML", () => {
    const html = buildAuditHtmlReport(makeReport({ geoAudit: makeGeoAudit() }));
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("Provenance legend");
    expect(html).toContain("Deterministic GEO checks");
    expect(html).toContain("<td>72/100 - weighted inputs</td>");
    expect(html).toContain("<td>estimated</td>");
    expect(html).toContain("Not available — connect Google Search Console credentials");
  });

  it("corrects the PPTX cover and carries the legend on the provenance slide", async () => {
    const zip = await JSZip.loadAsync(await buildAuditPptxReport(makeReport({ geoAudit: makeGeoAudit() })));
    const cover = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    expect(slides.length).toBeGreaterThan(3);
    expect(cover).not.toContain("All figures are measured");
    expect(cover).toContain("Provenance legend");
    const provenanceSlide = (await zip.file(`ppt/slides/slide${slides.length}.xml`)?.async("string")) ?? "";
    expect(provenanceSlide).toContain("Provenance legend");
    expect(provenanceSlide).toContain("Simulated");
  });

  it("adds HTML/PPTX export buttons without removing or relabelling existing ones", () => {
    const ui = readFileSync(
      new URL("../src/components/pages/AuditOverviewClient.tsx", import.meta.url),
      "utf8",
    );
    const labels = [...ui.matchAll(/\{ label: "(Export [^"]+|Issue Report)"/g)].map((match) => match[1]);
    expect(labels).toEqual(["Issue Report", "Export CSV", "Export PDF", "Export HTML", "Export PPTX"]);
    expect(ui).toContain('handleExport(format: "csv" | "html" | "pdf" | "pptx")');
    expect(ui).toContain('fetch("/api/audit-report"');

    const route = readFileSync(
      new URL("../src/app/api/audit-report/route.ts", import.meta.url),
      "utf8",
    );
    expect(route).toContain("requestSchema.safeParse(payload)");
    expect(route).toContain("{ status: 400 }");
  });
});
