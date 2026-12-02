/**
 * Validation for audit reports submitted to the export endpoint.
 *
 * The browser already holds the report it rendered, so exports render that exact
 * payload instead of re-crawling the site. Validation keeps malformed or
 * unexpected JSON out of the report writers.
 */

import { z } from "zod";
import type { GeoAuditReport } from "../../../rules/geo/types.ts";

const priority = z.enum(["P0", "P1", "P2", "P3"]);
const effort = z.enum(["low", "medium", "high"]);

const actionItem = z.object({
  id: z.string(),
  priority,
  category: z.enum(["technical", "headings", "images", "gsc", "keywords", "schema", "geo"]),
  title: z.string(),
  description: z.string(),
  impact: z.string(),
  effort,
  affectedUrlsCount: z.number(),
  remediationGuide: z.string(),
});

const technicalHealth = z.object({
  statusCode: z.number(),
  isHttps: z.boolean(),
  sslValid: z.boolean(),
  responseTimeMs: z.number(),
  server: z.string(),
  hasCompression: z.boolean(),
  securityHeaders: z.object({
    hasHsts: z.boolean(),
    hasCsp: z.boolean(),
    hasXFrameOptions: z.boolean(),
    hasXContentTypeOptions: z.boolean(),
  }),
});

const crawlability = z.object({
  hasRobotsTxt: z.boolean(),
  robotsTxtUrl: z.string(),
  isIndexable: z.boolean(),
  hasNoindex: z.boolean(),
  hasNofollow: z.boolean(),
  canonicalUrl: z.string().nullable(),
  isCanonicalSelfReferencing: z.boolean(),
  discoveredSitemaps: z.array(z.string()),
  totalInternalLinksDiscovered: z.number(),
  totalExternalLinksDiscovered: z.number(),
});

const onPage = z.object({
  title: z.string(),
  titleLength: z.number(),
  titlePixelWidth: z.number(),
  isTitleBudgetCompliant: z.boolean(),
  metaDescription: z.string(),
  metaDescriptionLength: z.number(),
  isMetaBudgetCompliant: z.boolean(),
  wordCount: z.number(),
  readingTimeMinutes: z.number(),
  primaryLanguage: z.string(),
  hasViewportTag: z.boolean(),
});

const headings = z.object({
  totalHeadings: z.number(),
  h1Count: z.number(),
  h2Count: z.number(),
  h3Count: z.number(),
  h4Count: z.number(),
  h5Count: z.number(),
  h6Count: z.number(),
  hierarchyValid: z.boolean(),
  issuesCount: z.number(),
  sampleH1: z.string(),
});

const images = z.object({
  totalImages: z.number(),
  missingAltCount: z.number(),
  oversizedCount: z.number(),
  unsizedCount: z.number().optional(),
  legacyFormatCount: z.number(),
  lazyLoadedCount: z.number(),
  optimizationOpportunityBytes: z.number(),
});

const searchConsole = z.object({
  isConnected: z.boolean(),
  siteUrl: z.string(),
  periodDays: z.number(),
  totalClicks: z.number(),
  totalImpressions: z.number(),
  averageCtr: z.number(),
  averagePosition: z.number(),
  cannibalizationDetectedCount: z.number(),
  topQueries: z.array(
    z.object({
      query: z.string(),
      clicks: z.number(),
      impressions: z.number(),
      ctr: z.number(),
      position: z.number(),
    }),
  ),
});

const keywords = z.object({
  totalTargetKeywords: z.number(),
  top10KeywordsCount: z.number(),
  top3KeywordsCount: z.number(),
  averageKeywordDifficulty: z.number(),
  contentGapsIdentified: z.number(),
  topOpportunities: z.array(
    z.object({
      keyword: z.string(),
      searchVolume: z.number(),
      difficulty: z.number(),
      cpc: z.number(),
      intent: z.string(),
      opportunityScore: z.number(),
    }),
  ),
});

const schemaValidation = z.object({
  schemasDetected: z.array(z.string()),
  isValidJsonLd: z.boolean(),
  validationErrorsCount: z.number(),
  missingRecommendedSchemas: z.array(z.string()),
  richSnippetEligible: z.boolean(),
});

const aiGeoVisibility = z.object({
  visibilityScore: z.number(),
  brandEntityClarity: z.number(),
  factDensityScore: z.number(),
  dataAvailable: z.boolean(),
  methodology: z.string(),
  engineBreakdown: z.record(z.number()),
  estimatedCitationsAcrossEngines: z.object({
    googleAiOverviews: z.number(),
    perplexity: z.number(),
    chatgptSearch: z.number(),
    claude: z.number(),
  }),
  keyEntityStrengths: z.array(z.string()),
  recommendations: z.array(z.string()),
});

const algorithmImpact = z.object({
  potentiallyImpactedByRecentUpdates: z.boolean(),
  recentRelevantUpdates: z.array(
    z.object({
      name: z.string(),
      date: z.string(),
      kind: z.string(),
      notes: z.string(),
    }),
  ),
  riskRating: z.enum(["low", "medium", "high"]),
});

const dataProvenance = z.object({
  measured: z.array(z.string()),
  estimated: z.array(z.string()),
  unavailable: z.array(z.string()),
  simulated: z.boolean(),
  notes: z.array(z.string()),
});

/**
 * The deterministic GEO section is optional on older reports, but when present
 * it must survive validation instead of being stripped by Zod's default object
 * behaviour. The schema mirrors `rules/geo/types.ts` exactly (issue #27).
 */
const geoProvenance = z.object({
  measured: z.array(z.string()),
  estimated: z.array(z.string()),
  unavailable: z.array(z.string()),
});

const geoAuditSchema: z.ZodType<GeoAuditReport> = z.object({
  url: z.string(),
  domain: z.string(),
  capturedAt: z.string(),
  version: z.string(),
  llmsTxt: z.object({
    id: z.literal("llms_txt"),
    label: z.string(),
    provenance: z.enum(["measured", "estimated", "unavailable"]),
    url: z.string(),
    status: z.enum(["present", "absent", "invalid", "unavailable"]),
    httpStatus: z.number().nullable(),
    score: z.number().nullable(),
    checks: z.array(
      z.object({ id: z.string(), label: z.string(), pass: z.boolean(), detail: z.string() }),
    ),
    parsed: z
      .object({
        title: z.string().nullable(),
        summary: z.string().nullable(),
        sectionCount: z.number(),
        linkCount: z.number(),
        bytes: z.number(),
      })
      .nullable(),
    reason: z.string().optional(),
  }),
  aiCrawlers: z.object({
    id: z.literal("ai_crawlers"),
    label: z.string(),
    provenance: z.enum(["measured", "estimated", "unavailable"]),
    robotsUrl: z.string(),
    status: z.enum(["present", "absent", "unavailable"]),
    bots: z.array(
      z.object({
        bot: z.string(),
        status: z.enum(["allowed", "blocked", "unmentioned"]),
        matchedRule: z.string().nullable(),
        matchedGroup: z.string().nullable(),
      }),
    ),
    blockedBots: z.array(z.string()),
    allowedBots: z.array(z.string()),
    unmentionedBots: z.array(z.string()),
    reason: z.string().optional(),
  }),
  citability: z.object({
    id: z.literal("citability"),
    label: z.string(),
    score: z.number(),
    provenance: z.enum(["measured", "estimated", "unavailable"]),
    formula: z.string(),
    components: z.array(
      z.object({
        id: z.enum(["structured_data", "answer_coverage", "entity_signals", "content_depth", "citations"]),
        label: z.string(),
        weight: z.number(),
        score: z.number(),
        provenance: z.enum(["measured", "estimated", "unavailable"]),
        inputs: z.record(z.union([z.number(), z.string(), z.boolean(), z.array(z.string())])),
        notes: z.array(z.string()),
      }),
    ),
    version: z.string(),
  }),
  drift: z.object({
    id: z.literal("drift"),
    label: z.string(),
    provenance: z.enum(["measured", "estimated", "unavailable"]),
    status: z.enum(["pass", "fail", "no_baseline"]),
    failThreshold: z.number(),
    baselineCapturedAt: z.string().nullable(),
    currentCapturedAt: z.string(),
    scoreDelta: z.number().nullable(),
    deltas: z.array(
      z.object({
        metric: z.string(),
        before: z.union([z.number(), z.string(), z.null()]),
        after: z.union([z.number(), z.string(), z.null()]),
        change: z.number().nullable(),
        direction: z.enum(["up", "down", "flat", "changed"]),
      }),
    ),
    regressions: z.array(z.string()),
    reason: z.string().optional(),
  }),
  issues: z.array(
    z.object({
      id: z.string(),
      severity: z.enum(["critical", "high", "medium", "low", "info"]),
      title: z.string(),
      description: z.string(),
      remediation: z.string(),
    }),
  ),
  snapshot: z.object({
    version: z.string(),
    url: z.string(),
    domain: z.string(),
    capturedAt: z.string(),
    citabilityScore: z.number(),
    citabilityComponents: z.record(z.number()),
    llmsTxtStatus: z.enum(["present", "absent", "invalid", "unavailable"]),
    llmsTxtScore: z.number().nullable(),
    robotsStatus: z.enum(["present", "absent", "unavailable"]),
    blockedBots: z.array(z.string()),
    schemaTypes: z.array(z.string()),
    wordCount: z.number(),
    issueIds: z.array(z.string()),
  }),
  provenance: geoProvenance,
});

const cwvMetricShare = z.object({
  label: z.enum(["LCP", "INP", "CLS"]),
  goodPct: z.number(),
  needsWorkPct: z.number(),
  poorPct: z.number(),
  measuredValue: z.string(),
});

const cwvDeviceSnapshot = z.object({
  device: z.enum(["desktop", "mobile"]),
  provenance: z.enum(["measured", "estimated"]),
  metrics: z.array(cwvMetricShare),
});

const coreWebVitalsSchema = z.object({
  provenance: z.enum(["measured", "estimated"]),
  source: z.enum(["crux-psi", "local-heuristic"]),
  desktop: cwvDeviceSnapshot,
  mobile: cwvDeviceSnapshot,
});

export const auditReportSchema = z.object({
  id: z.string(),
  targetUrl: z.string(),
  domain: z.string(),
  createdAt: z.string(),
  durationMs: z.number(),
  overallScore: z.number(),
  scores: z.object({
    technical: z.number(),
    onPage: z.number(),
    headings: z.number(),
    images: z.number(),
    schema: z.number(),
    gsc: z.number(),
    aiVisibility: z.number(),
  }),
  technicalHealth,
  crawlability,
  onPage,
  headings,
  images,
  searchConsole,
  keywordsAndGaps: keywords,
  schemaValidation,
  aiGeoVisibility,
  geoAudit: geoAuditSchema.nullable().optional(),
  coreWebVitals: coreWebVitalsSchema.optional(),
  algorithmImpact,
  actionPlan: z.array(actionItem),
  dataProvenance,
});

export type ValidatedAuditReport = z.infer<typeof auditReportSchema>;
