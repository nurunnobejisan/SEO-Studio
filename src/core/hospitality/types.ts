export type HospitalityPropertyType = "Branded" | "Vanity" | "Independent";

export type ClientBaselineCohort = "current" | "pre_oct_2026";

export type InterpageTemplateFormat = "marriott" | "soft_vanity";

export type BacklinkExecutionStatus = "Completed" | "Awaiting" | "Declined" | "Paid";

export type DeliverableSection =
  | "Kickoff"
  | "On-Page SEO"
  | "Technical SEO"
  | "Off-Page SEO"
  | "Local SEO"
  | "Reporting";

export type DeliverableFormat = "pptx" | "xlsx" | "docx" | "csv" | "zip";

export const AWAITING_EXPORT_LABEL = "N/A — Awaiting Export";

export interface PropertyNap {
  name: string;
  address: string;
  phone: string;
  website: string;
}

export interface HospitalityPropertyProfile {
  id: string;
  name: string;
  slug: string;
  nameCode: string;
  domain: string;
  propertyType: HospitalityPropertyType;
  baselineCohort: ClientBaselineCohort;
  brandChain: string;
  brandRegexPattern: string;
  locationCity: string;
  compSetDomains: string[];
  nap: PropertyNap;
  roomTypes: string[];
  fbOutlets: string[];
  amenities: string[];
  usps: string[];
  optionalMenuAuditEnabled: boolean;
  optionalGbpEnabled: boolean;
  interpageTemplateFormat: InterpageTemplateFormat;
  updatedAt: string;
}

export type KeywordIntent =
  | "Transactional"
  | "Commercial"
  | "Informational"
  | "Navigational"
  | "Local/Venue";

export interface SemrushKeywordRow {
  keyword: string;
  volume: number | null;
  currentRank: number | null;
  previousRank: number | null;
  baselineRank: number | null;
  yoyRank: number | null;
  url: string;
  traffic: number | null;
  previousTraffic: number | null;
  cpc: number | null;
  kd: number | null;
  monthLabel: string;
  sourceFile: string;
}

export type AiEngineName = "ChatGPT" | "Perplexity" | "Gemini" | "AI Overviews";

export interface AiVisibilityPromptRow {
  prompt: string;
  engine: AiEngineName;
  brandMentioned: boolean;
  cited: boolean;
  citationUrl: string;
  competitorMentions: string[];
  previousBrandMentioned?: boolean;
  monthLabel: string;
  sourceFile: string;
}

export interface SiteAuditSummary {
  healthScore: number | null;
  initialHealthScore: number | null;
  errors: number | null;
  initialErrors: number | null;
  warnings: number | null;
  initialWarnings: number | null;
  notices: number | null;
  crawledPages: number | null;
  lcpMs: number | null;
  cls: number | null;
  inpMs: number | null;
  sourceFile: string;
}

export interface CrawledImageInfo {
  src: string;
  alt: string;
  sizeKb: number | null;
  width?: number;
  height?: number;
}

export interface InternalLinkEdge {
  target: string;
  anchor: string;
  isNav?: boolean;
}

export interface CrawlPageRow {
  url: string;
  statusCode: number;
  title: string;
  metaDescription: string;
  h1s: string[];
  headings: Array<{ level: number; text: string }>;
  wordCount: number;
  canonical: string;
  metaRobots: string;
  inSitemap: boolean;
  clickDepth: number;
  internalInlinks: number;
  internalOutlinks: InternalLinkEdge[];
  images: CrawledImageInfo[];
  jsonLdTypes: string[];
  jsonLdRaw: string[];
  bodySample: string;
  isReAudit?: boolean;
  sourceFile: string;
}

export interface CompetitorKeywordRow {
  keyword: string;
  volume: number | null;
  targetRank: number | null;
  previousTargetRank: number | null;
  competitorRanks: Record<string, number | null>;
  sourceFile: string;
}

export interface BacklinkProspectRow {
  domain: string;
  authorityScore: number;
  backlinksCount: number;
  competitorMatches: string[];
  targetLinked: boolean;
  category: string;
  tier: "Tier 1 (AS 40+)" | "Tier 2 (AS 15-39)" | "Tier 3 (AS 6-14)";
  status: BacklinkExecutionStatus;
  contactEmail?: string;
  targetUrl?: string;
  notes?: string;
  sourceFile: string;
}

export interface CitationDirectoryRow {
  directory: string;
  listedName: string;
  listedAddress: string;
  listedPhone: string;
  listedWebsite: string;
  listingUrl: string;
  sourceFile: string;
}

export interface Ga4GscSummary {
  organicSessionsCurrent: number | null;
  organicSessionsPrevious: number | null;
  organicSessionsBaseline: number | null;
  organicRevenueCurrent: number | null;
  gscClicksCurrent: number | null;
  gscClicksPrevious: number | null;
  gscImpressionsCurrent: number | null;
  gscImpressionsPrevious: number | null;
  sourceFile: string;
}

export interface IngestFileLog {
  id: string;
  filename: string;
  detectedType:
    | "semrush_positions"
    | "semrush_compset"
    | "ai_visibility_suite"
    | "site_audit_pdf"
    | "crawl_csv"
    | "reaudit_crawl_csv"
    | "backlinks_csv"
    | "citations_csv"
    | "ga4_gsc_csv"
    | "unknown";
  rowsAccepted: number;
  duplicatesRemoved: number;
  ingestedAt: string;
  isSampleFixture?: boolean;
}

export interface HospitalityDatasetBundle {
  keywords: SemrushKeywordRow[];
  compsetKeywords: CompetitorKeywordRow[];
  aiPrompts: AiVisibilityPromptRow[];
  siteAudit: SiteAuditSummary | null;
  crawlPages: CrawlPageRow[];
  reAuditPages: CrawlPageRow[];
  backlinks: BacklinkProspectRow[];
  citations: CitationDirectoryRow[];
  analytics: Ga4GscSummary | null;
  ingestLogs: IngestFileLog[];
}

export interface DeliverableExportRecord {
  deliverableNumber: number;
  id: string;
  lastExportedAt?: string;
  qaStatus?: "green" | "amber" | "red";
  filename?: string;
}

export interface DeliverableSpec {
  number: number;
  id: string;
  title: string;
  section: DeliverableSection;
  workbenchHref: string;
  format: DeliverableFormat;
  filenamePattern: string;
  optionalFlag?: "optionalMenuAuditEnabled" | "optionalGbpEnabled";
  minutesSaved: number;
  sourceRepo?: string;
  description: string;
}

export const DELIVERABLE_CATALOG: DeliverableSpec[] = [
  {
    number: 1,
    id: "discovery-session",
    title: "SEO/AI Discovery Session",
    section: "Kickoff",
    workbenchHref: "/kickoff",
    format: "docx",
    filenamePattern: "SEO AI Discovery Session - [Property Name].docx",
    minutesSaved: 90,
    description: "Target & comp set scraper extracting rooms, F&B, amenities, and Prep Work GEM prompt.",
  },
  {
    number: 2,
    id: "seo-baseline-ai-visibility",
    title: "SEO & AI Visibility Baseline Report",
    section: "Reporting",
    workbenchHref: "/reports?tab=baseline",
    format: "pptx",
    filenamePattern: "SEO & AI Visibility Baseline - [Property Name].pptx",
    minutesSaved: 150,
    sourceRepo: "seo-geo-visibility-studio",
    description: "Milan Master Baseline PPTX covering ChatGPT, Perplexity, Gemini, AI Overviews & organic baseline.",
  },
  {
    number: 3,
    id: "keyword-research",
    title: "Keyword Research",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=keyword-research",
    format: "xlsx",
    filenamePattern: "Keyword Research - [Property Name].xlsx",
    minutesSaved: 120,
    description: "Bulk SEMrush CSV merger, deduplicator, 5-intent classifier, and topic cluster workbook.",
  },
  {
    number: 4,
    id: "compsets-keywords-analysis",
    title: "Compsets Keywords Analysis",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=compset-gap",
    format: "xlsx",
    filenamePattern: "Competitors Keyword Analysis - [Property Name].xlsx",
    minutesSaved: 105,
    description: "Target vs. 3-5 competitors gap matrix isolating Missing (comp top 20) and Weak keywords.",
  },
  {
    number: 5,
    id: "compset-ranking-report",
    title: "Keyword Ranking Report (Comp Set)",
    section: "Reporting",
    workbenchHref: "/reports?tab=compset-ranking",
    format: "xlsx",
    filenamePattern: "Keyword Ranking Report update for comp set - [Property Name].xlsx",
    minutesSaved: 75,
    description: "Position Tracking diff-checker with rank-delta indicators and share-of-voice summary.",
  },
  {
    number: 6,
    id: "title-meta",
    title: "Title & Meta Description",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=title-meta",
    format: "xlsx",
    filenamePattern: "Title_Meta Description - [Property Name].xlsx",
    minutesSaved: 110,
    description: "Character & pixel validator (<=580px Title, <=920px Meta) with hospitality drafts.",
  },
  {
    number: 7,
    id: "usp-headline-optimization",
    title: "USP & Headline Optimization",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=usp-headlines",
    format: "docx",
    filenamePattern: "USP and Headline Optimization - [Property Name].docx",
    minutesSaved: 95,
    description: "Current H1/hero copy + competitor USP differentiator and structured DOCX brief.",
  },
  {
    number: 8,
    id: "heading-structure",
    title: "Heading Structure Optimization",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=headings",
    format: "xlsx",
    filenamePattern: "Heading Structure Optimization - [Property Name].xlsx",
    minutesSaved: 85,
    description: "H1-H6 DOM tree auditor flagging missing/multiple H1s, skipped levels, and keyword gaps.",
  },
  {
    number: 9,
    id: "menu-audit",
    title: "Menu Audits (Optional)",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=menu-audit",
    format: "xlsx",
    filenamePattern: "Menu Audit - [HOTEL NAMECODE].xlsx",
    optionalFlag: "optionalMenuAuditEnabled",
    minutesSaved: 60,
    description: "Navigation UX depth & missing revenue page detector (Dining, Weddings, Offers, Gallery).",
  },
  {
    number: 10,
    id: "interpage-linking",
    title: "Interpage Linking",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=interpage-linking",
    format: "xlsx",
    filenamePattern: "Interpage Linking - [Property Name].xlsx",
    minutesSaved: 90,
    description: "Orphan & depth >3 detector with Marriott Brand & New Soft/Vanity XLSX templates.",
  },
  {
    number: 11,
    id: "image-optimization",
    title: "Image Optimization",
    section: "On-Page SEO",
    workbenchHref: "/on-page?tab=images",
    format: "xlsx",
    filenamePattern: "Image Optimization - [Property Name].xlsx",
    minutesSaved: 80,
    description: "Flags images >150KB & missing/generic alt text; drafts ADA-compliant hospitality alt copy.",
  },
  {
    number: 12,
    id: "technical-audit",
    title: "Technical Audit Deck",
    section: "Technical SEO",
    workbenchHref: "/reports?tab=technical-decks",
    format: "pptx",
    filenamePattern: "Technical Audit of [Property Name].pptx",
    minutesSaved: 135,
    description: "Crawl health, HTTP status, indexation, and Core Web Vitals executive PPTX deck.",
  },
  {
    number: 13,
    id: "sitemap-navigation",
    title: "Sitemap & Navigation Optimization",
    section: "Technical SEO",
    workbenchHref: "/technical?tab=sitemap",
    format: "xlsx",
    filenamePattern: "Sitemap & Navigation Optimization - [Property Name].xlsx",
    minutesSaved: 70,
    description: "Cross-checks sitemap.xml against HTTP 200/301/404/5xx, noindex tags, and canonicals.",
  },
  {
    number: 14,
    id: "duplicate-content",
    title: "Duplicate Content Audit",
    section: "Technical SEO",
    workbenchHref: "/technical?tab=duplicate-content",
    format: "xlsx",
    filenamePattern: "Duplicate Content Audit - [Property Name].xlsx",
    minutesSaved: 75,
    description: "Jaccard / token shingle cosine similarity auditor flagging >=80% near-duplicates.",
  },
  {
    number: 15,
    id: "schema-markup",
    title: "Schema Markup Deck & JSON-LD",
    section: "Technical SEO",
    workbenchHref: "/reports?tab=technical-decks",
    format: "pptx",
    filenamePattern: "Schema Markup - [Property Name].pptx",
    minutesSaved: 100,
    sourceRepo: "schemacraft-ai",
    description: "Live JSON-LD validator & generator for Hotel, LodgingBusiness, Restaurant, FAQPage, BreadcrumbList.",
  },
  {
    number: 16,
    id: "site-tech-reaudit",
    title: "Site Tech Re-Audit Report",
    section: "Technical SEO",
    workbenchHref: "/reports?tab=technical-decks",
    format: "pptx",
    filenamePattern: "Tech Performance Re-Audit - [Property Name].pptx",
    minutesSaved: 110,
    description: "Initial Crawl vs. Post-Fix Re-Audit comparator PPTX with before/after health score deltas.",
  },
  {
    number: 17,
    id: "internal-kickoff-strategy",
    title: "Internal Kickoff & Strategy List",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=strategy-list",
    format: "xlsx",
    filenamePattern: "Internal Kickoff & Strategy List Creation - [Property Name].xlsx",
    minutesSaved: 95,
    sourceRepo: "strategy-list-automation",
    description: "Master off-page linkable asset & target outreach workbook.",
  },
  {
    number: 18,
    id: "email-outreach",
    title: "Email Outreach Formatting",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=outreach",
    format: "docx",
    filenamePattern: "Email Outreach Pitches - [Property Name].docx",
    minutesSaved: 65,
    description: "Personalized mail-merge pitches with {{First_Name}}, {{Publication}}, {{Property_USP}}, {{Target_URL}}.",
  },
  {
    number: 19,
    id: "gbp-postings",
    title: "GBP Postings (Optional)",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=gbp-posts",
    format: "xlsx",
    filenamePattern: "GBP Posts - Hotel Approval [Property Name].xlsx",
    optionalFlag: "optionalGbpEnabled",
    minutesSaved: 55,
    description: "Monthly seasonal, dining, event & offer Google Business Profile posts (<=1,500 chars + UTM).",
  },
  {
    number: 20,
    id: "pr-distro-2027",
    title: "PR Drafting & 2027 Distro Template",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=pr-distro",
    format: "docx",
    filenamePattern: "PR Distro - 2027 Revised Template - [Property Name].docx",
    minutesSaved: 115,
    description: "AP-style hospitality press release matching PR Distro - 2027 Revised Template.",
  },
  {
    number: 21,
    id: "competitors-backlink-analysis",
    title: "Competitors Backlink Analysis (AS 6+)",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=backlink-cleaner",
    format: "xlsx",
    filenamePattern: "Competitors Backlink Analysis - [Property Name].xlsx",
    minutesSaved: 105,
    description: "SEMrush Referring Domains cleaner strictly enforcing Authority Score (AS) >= 6 & deduplication.",
  },
  {
    number: 22,
    id: "backlinking-execution",
    title: "Backlinking Strategy & Execution",
    section: "Off-Page SEO",
    workbenchHref: "/off-page?tab=execution-tracker",
    format: "xlsx",
    filenamePattern: "Backlinking Strategy & Execution - [Property Name].xlsx",
    minutesSaved: 80,
    description: "Live status tracker (Completed, Awaiting, Declined, Paid) with summary KPI cards.",
  },
  {
    number: 23,
    id: "google-map-citation",
    title: "Google Map Citation & NAP Audit",
    section: "Local SEO",
    workbenchHref: "/local",
    format: "xlsx",
    filenamePattern: "Google Map Citation - [Property Name].xlsx",
    minutesSaved: 85,
    description: "Audits Name, Address, Phone, Website across citation directories with mismatch flags.",
  },
  {
    number: 24,
    id: "monthly-seo-visibility",
    title: "Monthly SEO-Only Visibility Report",
    section: "Reporting",
    workbenchHref: "/reports?tab=monthly",
    format: "pptx",
    filenamePattern: "Monthly SEO Visibility Analysis - [Property Name].pptx",
    minutesSaved: 140,
    sourceRepo: "seo-visibility-report",
    description: "Monthly branded/vanity/indy PPTX deck with dynamic insights and non-branded movers (Vol >= 40).",
  },
  {
    number: 25,
    id: "quarterly-seo-ai-visibility",
    title: "Quarterly SEO & AI Visibility Report",
    section: "Reporting",
    workbenchHref: "/reports?tab=quarterly",
    format: "pptx",
    filenamePattern: "Quarterly SEO & AI Visibility Analysis - [Property Name].pptx",
    minutesSaved: 165,
    sourceRepo: "seo-geo-visibility-studio",
    description: "Quarterly QoQ organic growth + LLM prompt share-of-voice shift PPTX deck.",
  },
  {
    number: 26,
    id: "final-seo-geo-report",
    title: "Final SEO/GEO Project Report (18-Slide Master)",
    section: "Reporting",
    workbenchHref: "/reports?tab=final-18",
    format: "pptx",
    filenamePattern: "Final SEO & AI Visibility Analysis - [Property Name].pptx",
    minutesSaved: 240,
    sourceRepo: "seo-geo-visibility-studio",
    description: "18-slide campaign wrap-up deck with automatic Current vs. Pre-Oct 1, 2026 cohort routing.",
  },
];

export function resolveDeliverableFilename(
  spec: DeliverableSpec,
  property: Pick<HospitalityPropertyProfile, "name" | "nameCode">
): string {
  const safeName = (property.name || "Property").replace(/[\\/:*?"<>|]+/g, "").trim();
  const safeCode = (property.nameCode || "HTL").replace(/[\\/:*?"<>|]+/g, "").trim().toUpperCase();
  return spec.filenamePattern
    .replace("[Property Name]", safeName)
    .replace("[HOTEL NAME]", safeName)
    .replace("[HOTEL NAMECODE]", safeCode);
}
