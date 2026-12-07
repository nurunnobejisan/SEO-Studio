import { normalizeCrawlUrl, parseHtmlPage } from "@/core/crawler";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types";
import { detectWebsiteVertical, formatVerticalLabel } from "@/tasks/_shared/website-vertical";
import type {
  SearchEverywhereDomTelemetry,
  SearchEverywherePillar,
  SearchEverywhereReport,
  SearchEverywhereSignal,
  SignalProvenance,
  SignalStatus,
} from "./types";

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function statusFromScore(score: number | null): SignalStatus {
  if (score === null) return "unavailable";
  if (score >= 80) return "pass";
  if (score >= 55) return "warning";
  return "fail";
}

function makeSignal(
  id: string,
  label: string,
  score: number | null,
  provenance: SignalProvenance,
  evidence: string,
  remediation: string,
): SearchEverywhereSignal {
  const clamped = score === null ? null : Math.max(0, Math.min(100, Math.round(score)));
  return {
    id,
    label,
    score: clamped,
    status: statusFromScore(clamped),
    provenance,
    evidence,
    remediation,
  };
}

function avgMeasuredScore(signals: SearchEverywhereSignal[]): number {
  const valid = signals.map((s) => s.score).filter((v): v is number => typeof v === "number");
  if (valid.length === 0) return 0;
  return Math.round(valid.reduce((acc, v) => acc + v, 0) / valid.length);
}

/**
 * Extracts deterministic DOM signals relevant to AEO, GEO, AIO, and SXO across any website.
 */
export function extractSearchEverywhereDomSignals(html: string): SearchEverywhereDomTelemetry {
  if (!html || !html.trim()) {
    return {
      questionHeadingCount: 0,
      directAnswerBlockCount: 0,
      listCount: 0,
      tableCount: 0,
      faqAccordionCount: 0,
      semanticLandmarkCount: 0,
      interactiveActionCount: 0,
      reviewSignalsDetected: false,
      sameAsSocialCount: 0,
      researchCitationSignals: 0,
    };
  }

  const headingMatches = [...html.matchAll(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/gi)];
  const questionStarters = /^(how|what|why|when|where|who|which|can|does|is|are|should|do)\b/i;
  let questionHeadingCount = 0;
  for (const m of headingMatches) {
    const text = stripHtmlTags(m[1] ?? "");
    if (text.includes("?") || questionStarters.test(text)) {
      questionHeadingCount++;
    }
  }

  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
  let directAnswerBlockCount = 0;
  let researchCitationSignals = 0;
  for (const m of paragraphs) {
    const text = stripHtmlTags(m[1] ?? "");
    const words = text ? text.split(/\s+/).length : 0;
    if (words >= 20 && words <= 75) {
      directAnswerBlockCount++;
    }
    if (/\b(%|percent|study|survey|report|benchmark|according to|202\d)\b/i.test(text)) {
      researchCitationSignals++;
    }
  }

  const listCount = (html.match(/<(ul|ol)\b/gi) ?? []).length;
  const tableCount = (html.match(/<table\b/gi) ?? []).length;
  const faqAccordionCount =
    (html.match(/<details\b/gi) ?? []).length +
    (html.match(/aria-expanded=/gi) ?? []).length;

  const semanticLandmarkCount = (
    html.match(/<(main|article|section|header|footer|aside|nav)\b/gi) ?? []
  ).length;

  const interactiveActionCount = (
    html.match(/<(button|form)\b|type=["']submit["']/gi) ?? []
  ).length;

  const sameAsSocialCount = (
    html.match(/(linkedin\.com|twitter\.com|x\.com|github\.com|youtube\.com|instagram\.com|facebook\.com)/gi) ??
    []
  ).length;

  const reviewSignalsDetected =
    /AggregateRating|"review"|"ratingValue"|itemprop=["']ratingValue["']/i.test(html) ||
    /\b(reviews?|testimonials?|rated \d(\.\d)?)\b/i.test(stripHtmlTags(html));

  return {
    questionHeadingCount,
    directAnswerBlockCount,
    listCount,
    tableCount,
    faqAccordionCount,
    semanticLandmarkCount,
    interactiveActionCount,
    reviewSignalsDetected,
    sameAsSocialCount,
    researchCitationSignals,
  };
}

/**
 * Evaluates a complete 5-pillar Search Everywhere Ecosystem scorecard (SEO, AEO, GEO, AIO, SXO)
 * strictly from measured FullWebsiteAuditReport data and live DOM signals for any website vertical.
 */
export function buildSearchEverywhereReport(opts: {
  report: FullWebsiteAuditReport;
  html: string;
  durationMs: number;
}): SearchEverywhereReport {
  const { report, html } = opts;
  const parsed = html ? parseHtmlPage(html, report.targetUrl) : null;

  const pageRecord = {
    crawlRunId: "se-eval",
    url: report.targetUrl,
    finalUrl: report.targetUrl,
    statusCode: report.technicalHealth.statusCode,
    redirectChain: [],
    canonical: report.crawlability.canonicalUrl,
    robotsMeta: null,
    title: report.onPage.title,
    metaDescription: report.onPage.metaDescription,
    h1H6: [],
    wordCount: report.onPage.wordCount,
    contentHash: "",
    images: [],
    internalLinks: [],
    externalLinks: [],
    hreflang: [],
    jsonLd: parsed?.jsonLd ?? [],
    openGraph: parsed?.openGraph ?? {},
    responseTimeMs: report.technicalHealth.responseTimeMs,
    depth: 0,
    inSitemap: report.crawlability.discoveredSitemaps.length > 0,
    needsJsRendering: false,
    issues: [],
    crawledAt: report.createdAt,
  };

  const vertical = detectWebsiteVertical([pageRecord], {
    name: report.domain,
    url: report.targetUrl,
  });
  const verticalLabel = formatVerticalLabel(vertical);
  const dom = extractSearchEverywhereDomSignals(html);

  const schemasLower = report.schemaValidation.schemasDetected.map((s) => s.toLowerCase());
  const hasFaqOrHowTo = schemasLower.some(
    (s) => s.includes("faqpage") || s.includes("howto") || s.includes("qapage"),
  );
  const hasBrandEntitySchema = schemasLower.some((s) =>
    ["organization", "hotel", "lodgingbusiness", "localbusiness", "product", "softwareapplication", "newsmediaorganization", "financialservice"].some((k) =>
      s.includes(k),
    ),
  );
  const hasReviewSchema = schemasLower.some(
    (s) => s.includes("aggregaterating") || s.includes("review") || s.includes("rating"),
  );

  // ── 1. SEO: Can people find you? ───────────────────────────────────────────
  const secHeaderCount = Object.values(report.technicalHealth.securityHeaders).filter(Boolean).length;
  const techHealthScore = Math.round(
    (report.technicalHealth.isHttps ? 30 : 0) +
      (report.technicalHealth.statusCode === 200 ? 25 : 0) +
      (report.technicalHealth.responseTimeMs <= 1200 ? 20 : 10) +
      (report.technicalHealth.hasCompression ? 10 : 0) +
      secHeaderCount * 3.75,
  );
  const onPageScore = Math.round(
    (report.onPage.isTitleBudgetCompliant ? 35 : report.onPage.titleLength > 0 ? 15 : 0) +
      (report.onPage.isMetaBudgetCompliant ? 25 : report.onPage.metaDescriptionLength > 0 ? 10 : 0) +
      (report.headings.h1Count === 1 ? 20 : report.headings.h1Count > 0 ? 10 : 0) +
      (report.crawlability.isCanonicalSelfReferencing ? 20 : report.crawlability.canonicalUrl ? 10 : 0),
  );
  const topicalScore = Math.round(
    (report.onPage.wordCount >= 600 ? 45 : report.onPage.wordCount >= 300 ? 30 : 10) +
      (report.headings.h2Count >= 3 ? 25 : report.headings.h2Count >= 1 ? 15 : 0) +
      (report.crawlability.totalInternalLinksDiscovered >= 10
        ? 30
        : report.crawlability.totalInternalLinksDiscovered >= 3
        ? 18
        : 5),
  );
  const originalResearchScore = Math.min(
    100,
    Math.round(
      (dom.researchCitationSignals >= 2 ? 45 : dom.researchCitationSignals === 1 ? 25 : 10) +
        (dom.tableCount >= 1 ? 25 : 5) +
        (report.crawlability.totalExternalLinksDiscovered >= 2 ? 30 : report.crawlability.totalExternalLinksDiscovered === 1 ? 15 : 5),
    ),
  );

  const seoSignals: SearchEverywhereSignal[] = [
    makeSignal(
      "seo-tech-health",
      "Technical health",
      techHealthScore,
      "measured",
      `HTTP ${report.technicalHealth.statusCode}, HTTPS=${report.technicalHealth.isHttps}, ${report.technicalHealth.responseTimeMs}ms latency, ${secHeaderCount}/4 security headers.`,
      "Serve pages over HTTPS with HTTP 200, Brotli/Gzip compression, sub-1s response time, and complete HSTS/CSP security headers.",
    ),
    makeSignal(
      "seo-onpage",
      "On-page optimization",
      onPageScore,
      "measured",
      `Title ${report.onPage.titlePixelWidth}px, Meta ${report.onPage.metaDescriptionLength} chars, ${report.headings.h1Count} H1, canonical self-ref=${report.crawlability.isCanonicalSelfReferencing}.`,
      "Keep titles under 580px, meta descriptions under 920px, use exactly one H1 tag, and enforce a self-referencing canonical URL.",
    ),
    makeSignal(
      "seo-topical",
      "Topical authority",
      topicalScore,
      "measured",
      `${report.onPage.wordCount} words, ${report.headings.h2Count} H2 sections, ${report.crawlability.totalInternalLinksDiscovered} internal links discovered.`,
      `Expand ${verticalLabel} hub copy with descriptive subtopics and link logically across child pages.`,
    ),
    makeSignal(
      "seo-research",
      "Original research",
      originalResearchScore,
      "estimated",
      `${dom.researchCitationSignals} data/benchmark passages, ${dom.tableCount} structured data tables, ${report.crawlability.totalExternalLinksDiscovered} external source links.`,
      "Add primary benchmarks, pricing or comparison tables, or verified statistics supported by outbound source links.",
    ),
    makeSignal(
      "seo-backlinks",
      "Backlinks & mentions",
      report.searchConsole.isConnected ? Math.min(100, Math.round(report.scores.gsc)) : null,
      report.searchConsole.isConnected ? "measured" : "unavailable",
      report.searchConsole.isConnected
        ? `GSC connected: ${report.searchConsole.totalClicks} clicks, avg position ${report.searchConsole.averagePosition.toFixed(1)}.`
        : "No Search Console or third-party backlink connector active; referring domains cannot be verified from a single page crawl.",
      "Connect Google Search Console or import referring-domain reports to verify external authority and brand mentions.",
    ),
  ];

  // ── 2. AEO: Can your content answer the question? ──────────────────────────
  const directAnswerScore = Math.min(
    100,
    Math.round(
      (dom.directAnswerBlockCount >= 3 ? 85 : dom.directAnswerBlockCount * 28) +
        (report.headings.h2Count >= 2 ? 15 : 0),
    ),
  );
  const conversationalScore = Math.min(
    100,
    Math.round(
      (dom.questionHeadingCount >= 2 ? 60 : dom.questionHeadingCount * 28) +
        (report.onPage.wordCount >= 350 ? 40 : 15),
    ),
  );
  const intentQuestionScore = Math.min(
    100,
    dom.questionHeadingCount >= 4 ? 100 : dom.questionHeadingCount * 25 + 15,
  );
  const featuredSnippetScore = Math.min(
    100,
    Math.round(
      (hasFaqOrHowTo ? 40 : 10) +
        (dom.listCount >= 2 ? 35 : dom.listCount * 18) +
        (dom.tableCount >= 1 ? 25 : 0),
    ),
  );
  const questionLedScore = Math.min(
    100,
    Math.round(
      (dom.faqAccordionCount >= 2 ? 50 : dom.faqAccordionCount * 22) +
        (hasFaqOrHowTo ? 35 : 0) +
        (dom.questionHeadingCount >= 1 ? 15 : 0),
    ),
  );

  const aeoSignals: SearchEverywhereSignal[] = [
    makeSignal(
      "aeo-direct-answers",
      "Direct answers",
      directAnswerScore,
      "measured",
      `${dom.directAnswerBlockCount} concise 20–75 word answer paragraphs measured in DOM.`,
      "Place a crisp 40–60 word factual answer paragraph directly beneath each primary subheading.",
    ),
    makeSignal(
      "aeo-conversational",
      "Conversational queries",
      conversationalScore,
      "estimated",
      `${dom.questionHeadingCount} natural-language headings across ${report.onPage.wordCount} total words.`,
      `Mirror real buyer phrasing for ${verticalLabel} queries (how, what, why, pricing, availability) in H2 and H3 subheadings.`,
    ),
    makeSignal(
      "aeo-intent-questions",
      "Intent-based questions",
      intentQuestionScore,
      "measured",
      `${dom.questionHeadingCount} explicit question-led H2–H4 headings found.`,
      "Convert key section headings into high-intent user questions covering selection, comparison, and next steps.",
    ),
    makeSignal(
      "aeo-snippets",
      "Featured snippets",
      featuredSnippetScore,
      "measured",
      `${dom.listCount} bulleted/numbered lists, ${dom.tableCount} tables, FAQPage/HowTo schema=${hasFaqOrHowTo}.`,
      "Format definitions, steps, and comparisons using clean ordered/unordered lists, HTML tables, and FAQPage JSON-LD.",
    ),
    makeSignal(
      "aeo-question-led",
      "Question-led content",
      questionLedScore,
      "measured",
      `${dom.faqAccordionCount} interactive Q&A/accordion elements and FAQ markup=${hasFaqOrHowTo}.`,
      "Add an expandable FAQ block backed by matching verified Question/Answer JSON-LD pairs.",
    ),
  ];

  // ── 3. GEO: Does AI recommend you? ─────────────────────────────────────────
  const geoCitabilityScore = report.geoAudit?.citability.score ?? report.aiGeoVisibility.visibilityScore;
  const brandEntityScore = Math.round(
    (hasBrandEntitySchema ? 55 : 15) +
      (report.schemaValidation.isValidJsonLd && report.schemaValidation.validationErrorsCount === 0
        ? 30
        : 0) +
      (report.onPage.titleLength > 0 ? 15 : 0),
  );
  const reviewCredibilityScore = Math.round(
    (hasReviewSchema ? 55 : 0) + (dom.reviewSignalsDetected ? 40 : 15),
  );
  const hasOgMeta = Boolean(parsed?.openGraph?.title || parsed?.openGraph?.image);
  const socialCommunityScore = Math.min(
    100,
    Math.round((hasOgMeta ? 45 : 10) + Math.min(55, dom.sameAsSocialCount * 18)),
  );
  const llmsPresent = report.geoAudit?.llmsTxt.status === "present";
  const h1MatchesTitle =
    Boolean(report.headings.sampleH1) &&
    report.onPage.title
      .toLowerCase()
      .includes(report.headings.sampleH1.trim().toLowerCase().slice(0, 12));
  const brandConsistencyScore = Math.round(
    (h1MatchesTitle ? 35 : report.headings.sampleH1 ? 15 : 0) +
      (report.crawlability.isCanonicalSelfReferencing ? 35 : 10) +
      (llmsPresent ? 30 : 10),
  );

  const geoSignals: SearchEverywhereSignal[] = [
    makeSignal(
      "geo-ai-citations",
      "AI citations",
      report.aiGeoVisibility.dataAvailable ? report.aiGeoVisibility.visibilityScore : geoCitabilityScore,
      report.aiGeoVisibility.dataAvailable ? "measured" : "estimated",
      `On-page citability score ${geoCitabilityScore}/100${report.aiGeoVisibility.dataAvailable ? " (live citation telemetry connected)" : " (live AI-engine citation polling not connected)"}.`,
      "Increase verifiable statistics, entity definitions, and structured Q&A summaries so AI engines can quote facts verbatim.",
    ),
    makeSignal(
      "geo-brand-mentions",
      "Trusted brand mentions",
      brandEntityScore,
      "measured",
      `JSON-LD types: ${report.schemaValidation.schemasDetected.join(", ") || "none detected"}.`,
      `Publish canonical ${verticalLabel} entity JSON-LD with verified name, official URL, logo, and sameAs organization links.`,
    ),
    makeSignal(
      "geo-reviews",
      "Reviews & credibility",
      reviewCredibilityScore,
      "measured",
      `AggregateRating/Review schema=${hasReviewSchema}, on-page social/review cues=${dom.reviewSignalsDetected}.`,
      "Surface authentic customer testimonials and valid Review/AggregateRating structured data where policies allow.",
    ),
    makeSignal(
      "geo-social",
      "Social & community content",
      socialCommunityScore,
      "measured",
      `Open Graph metadata=${hasOgMeta}, ${dom.sameAsSocialCount} official social/community profile links detected.`,
      "Add Open Graph/Twitter card tags and link verified official social channels in page chrome and schema sameAs.",
    ),
    makeSignal(
      "geo-consistent-facts",
      "Consistent brand facts",
      brandConsistencyScore,
      "measured",
      `H1-to-Title match=${h1MatchesTitle}, self-canonical=${report.crawlability.isCanonicalSelfReferencing}, llms.txt=${report.geoAudit?.llmsTxt.status ?? "unknown"}.`,
      "Align brand name, canonical URL, title, H1, and /llms.txt summary so AI aggregators do not merge conflicting facts.",
    ),
  ];

  // ── 4. AIO: Can AI read your content? ──────────────────────────────────────
  const blockedBots = report.geoAudit?.aiCrawlers.blockedBots ?? [];
  const crawlerAccessScore = report.crawlability.hasRobotsTxt
    ? Math.max(0, 100 - blockedBots.length * 25)
    : 75;
  const machineReadableScore = Math.round(
    (llmsPresent ? 60 : report.geoAudit?.llmsTxt.status === "invalid" ? 25 : 15) +
      (report.onPage.primaryLanguage ? 20 : 0) +
      (report.technicalHealth.hasCompression ? 20 : 10),
  );
  const structuredDataScore = Math.round(
    (report.schemaValidation.isValidJsonLd ? 60 : 15) +
      (report.schemaValidation.schemasDetected.length >= 2 ? 25 : report.schemaValidation.schemasDetected.length * 12) +
      (report.schemaValidation.validationErrorsCount === 0 ? 15 : 0),
  );
  const hierarchyScore = Math.round(
    (report.headings.hierarchyValid ? 50 : 15) +
      (report.headings.h1Count === 1 ? 25 : 5) +
      (dom.semanticLandmarkCount >= 3 ? 25 : dom.semanticLandmarkCount * 8),
  );
  const retrievalScore = Math.round(
    (report.crawlability.isIndexable ? 45 : 0) +
      (!report.crawlability.hasNoindex ? 25 : 0) +
      (report.onPage.wordCount >= 250 ? 30 : 10),
  );

  const aioSignals: SearchEverywhereSignal[] = [
    makeSignal(
      "aio-crawler-access",
      "AI crawler access",
      crawlerAccessScore,
      "measured",
      report.crawlability.hasRobotsTxt
        ? `robots.txt present; blocked AI bots: ${blockedBots.length > 0 ? blockedBots.join(", ") : "none"}.`
        : "No robots.txt blocking AI bots detected.",
      "Allow intentional AI retrieval user-agents (OAI-SearchBot, GPTBot, ClaudeBot, PerplexityBot) in robots.txt on public pages.",
    ),
    makeSignal(
      "aio-machine-readable",
      "Machine-readable content",
      machineReadableScore,
      "measured",
      `/llms.txt status: ${report.geoAudit?.llmsTxt.status ?? "absent"}, lang="${report.onPage.primaryLanguage || "unset"}".`,
      "Publish a valid /llms.txt manifest summarizing key URLs in clean Markdown and declare <html lang>.",
    ),
    makeSignal(
      "aio-structured-data",
      "Structured data",
      structuredDataScore,
      "measured",
      `${report.schemaValidation.schemasDetected.length} JSON-LD schemas detected, ${report.schemaValidation.validationErrorsCount} syntax errors.`,
      "Deploy valid @graph JSON-LD structured data matching visible on-page entities with zero JSON syntax errors.",
    ),
    makeSignal(
      "aio-hierarchy",
      "Clear content hierarchy",
      hierarchyScore,
      "measured",
      `Heading hierarchy valid=${report.headings.hierarchyValid} (${report.headings.h1Count} H1, ${report.headings.h2Count} H2), ${dom.semanticLandmarkCount} semantic landmarks.`,
      "Maintain a strict single H1 -> H2 -> H3 outline inside semantic <main> and <article>/<section> containers.",
    ),
    makeSignal(
      "aio-retrieval",
      "AI retrieval eligibility",
      retrievalScore,
      "measured",
      `Indexable=${report.crawlability.isIndexable}, noindex=${report.crawlability.hasNoindex}, ${report.onPage.wordCount} parseable words.`,
      "Ensure important pages are indexable without accidental noindex/nosnippet rules and render copy cleanly in server HTML.",
    ),
  ];

  // ── 5. SXO: Can users complete their goals? ────────────────────────────────
  const intentAlignScore = Math.round(
    (report.onPage.titleLength > 0 && report.headings.h1Count === 1 ? 55 : 25) +
      (dom.interactiveActionCount >= 1 ? 25 : 5) +
      (report.crawlability.totalInternalLinksDiscovered >= 4 ? 20 : 10),
  );
  const mobileVitals = report.coreWebVitals?.mobile.metrics ?? [];
  const lcpGood = mobileVitals.find((m) => m.label === "LCP")?.goodPct ?? 70;
  const cwvScore = Math.round(
    lcpGood * 0.6 +
      (report.images.oversizedCount === 0 ? 20 : 5) +
      (report.images.legacyFormatCount === 0 ? 20 : 8),
  );
  const agentFriendlyScore = Math.round(
    (report.onPage.hasViewportTag ? 35 : 0) +
      (report.images.totalImages === 0 || report.images.missingAltCount === 0
        ? 35
        : Math.max(5, 35 - report.images.missingAltCount * 5)) +
      (dom.interactiveActionCount >= 1 ? 30 : 10),
  );
  const scannableScore = Math.round(
    (report.headings.h2Count >= 2 ? 35 : 10) +
      (dom.listCount >= 1 ? 30 : 10) +
      (report.onPage.readingTimeMinutes <= 12 && report.onPage.wordCount >= 200 ? 35 : 15),
  );

  const sxoSignals: SearchEverywhereSignal[] = [
    makeSignal(
      "sxo-intent-alignment",
      "Search intent alignment",
      intentAlignScore,
      "measured",
      `Detected ${verticalLabel} page with clear H1/title alignment and ${dom.interactiveActionCount} conversion/form controls.`,
      `Keep the primary hero promise aligned with search intent and place clear primary next-step actions above the fold.`,
    ),
    makeSignal(
      "sxo-cwv",
      "Core Web Vitals",
      cwvScore,
      report.coreWebVitals?.provenance ?? "estimated",
      `Mobile LCP good share ${lcpGood}% (${report.coreWebVitals?.source ?? "local-heuristic"}), ${report.images.oversizedCount} oversized & ${report.images.legacyFormatCount} legacy-format images.`,
      "Serve WebP/AVIF images with explicit width/height attributes and preload critical hero resources.",
    ),
    makeSignal(
      "sxo-social-proof",
      "Contextual social proof",
      reviewCredibilityScore,
      "measured",
      `Structured review schema=${hasReviewSchema}, on-page social proof signals=${dom.reviewSignalsDetected}.`,
      "Embed verified testimonials, ratings, or trust badges adjacent to primary conversion actions.",
    ),
    makeSignal(
      "sxo-agent-friendly",
      "Agent-friendly experiences",
      agentFriendlyScore,
      "measured",
      `Mobile viewport=${report.onPage.hasViewportTag}, missing alt images=${report.images.missingAltCount}/${report.images.totalImages}, interactive controls=${dom.interactiveActionCount}.`,
      "Provide complete image alt descriptions, responsive viewport scaling, and semantic accessible form/button controls.",
    ),
    makeSignal(
      "sxo-scannable",
      "Scannable content",
      scannableScore,
      "measured",
      `${report.onPage.readingTimeMinutes} min read across ${report.headings.h2Count} H2 headings and ${dom.listCount} bulleted/numbered lists.`,
      "Break dense paragraphs into short blocks under scannable H2/H3 headings, checklists, and summary tables.",
    ),
  ];

  const pillars: SearchEverywherePillar[] = [
    {
      id: "seo",
      code: "SEO",
      title: "Search Engine Optimization",
      question: "Can people find you?",
      score: avgMeasuredScore(seoSignals),
      status: statusFromScore(avgMeasuredScore(seoSignals)),
      provenance: "measured",
      signals: seoSignals,
    },
    {
      id: "aeo",
      code: "AEO",
      title: "Answer Engine Optimization",
      question: "Can your content answer the question?",
      score: avgMeasuredScore(aeoSignals),
      status: statusFromScore(avgMeasuredScore(aeoSignals)),
      provenance: "measured",
      signals: aeoSignals,
    },
    {
      id: "geo",
      code: "GEO",
      title: "Generative Engine Optimization",
      question: "Does AI recommend you?",
      score: avgMeasuredScore(geoSignals),
      status: statusFromScore(avgMeasuredScore(geoSignals)),
      provenance: report.aiGeoVisibility.dataAvailable ? "measured" : "estimated",
      signals: geoSignals,
    },
    {
      id: "aio",
      code: "AIO",
      title: "AI Readability & Optimization",
      question: "Can AI read your content?",
      score: avgMeasuredScore(aioSignals),
      status: statusFromScore(avgMeasuredScore(aioSignals)),
      provenance: "measured",
      signals: aioSignals,
    },
    {
      id: "sxo",
      code: "SXO",
      title: "Search Experience Optimization",
      question: "Can users complete their goals?",
      score: avgMeasuredScore(sxoSignals),
      status: statusFromScore(avgMeasuredScore(sxoSignals)),
      provenance: "measured",
      signals: sxoSignals,
    },
  ];

  const overallScore = Math.round(
    pillars.reduce((sum, p) => sum + p.score, 0) / pillars.length,
  );

  const topActions = pillars
    .flatMap((p) =>
      p.signals
        .filter((s) => s.status === "fail" || s.status === "warning")
        .map((s) => ({
          pillar: p.code,
          signalLabel: s.label,
          severity: (s.status === "fail" ? "high" : "medium") as "high" | "medium",
          score: s.score ?? 0,
          remediation: s.remediation,
        })),
    )
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map(({ pillar, signalLabel, severity, remediation }) => ({
      pillar,
      signalLabel,
      severity,
      remediation,
    }));

  return {
    targetUrl: normalizeCrawlUrl(report.targetUrl, report.targetUrl, true) ?? report.targetUrl,
    domain: report.domain,
    vertical,
    verticalLabel,
    overallScore,
    createdAt: report.createdAt,
    durationMs: opts.durationMs,
    pillars,
    domTelemetry: dom,
    auditReport: report,
    topActions,
  };
}
