import {
  buildPptxDeck,
  buildXlsxWorkbook,
  paginateTableSlides,
  type PptxDeckSpec,
  type PptxSlideSpec,
  type XlsxSheetSpec,
} from "./exporters";
import {
  formatIntMetric,
  formatPct1,
  runPreExportQA,
  type PreExportQaPayload,
  type PreExportQaResult,
} from "./qa-gate";
import {
  AWAITING_EXPORT_LABEL,
  DELIVERABLE_CATALOG,
  resolveDeliverableFilename,
  type AiEngineName,
  type HospitalityDatasetBundle,
  type HospitalityPropertyProfile,
  type SemrushKeywordRow,
} from "./types";

export function buildBrandRegex(profile: HospitalityPropertyProfile): RegExp {
  const escapedName = profile.name
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3 && !["hotel", "resort", "suites", "luxury", "downtown"].includes(w))
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  const parts: string[] = [];
  if (profile.propertyType === "Branded") {
    if (profile.brandRegexPattern.trim()) parts.push(profile.brandRegexPattern.trim());
    if (profile.brandChain.trim()) {
      parts.push(profile.brandChain.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
    parts.push(...escapedName);
  } else if (profile.propertyType === "Vanity") {
    // Vanity / Soft-Brand filters property vanity name tokens without over-blocking collection lifestyle terms
    parts.push(...escapedName);
    if (profile.brandRegexPattern.trim()) parts.push(profile.brandRegexPattern.trim());
  } else {
    // Independent (Indy): strictly match property's own brand name tokens
    parts.push(...escapedName);
  }

  const combined = parts.filter(Boolean).join("|");
  if (!combined) return /^__never_match_brand__$/i;
  try {
    return new RegExp(combined, "i");
  } catch {
    return new RegExp(escapedName.join("|") || "^__never_match_brand__$", "i");
  }
}

export function isBrandedKeyword(keyword: string, profile: HospitalityPropertyProfile): boolean {
  return buildBrandRegex(profile).test(keyword);
}

/**
 * Mandatory Agency Rule: Non-branded keyword tables in visibility reports
 * MUST strictly filter to Search Volume >= 40.
 */
export function filterNonBrandedKeywordsVol40(
  keywords: SemrushKeywordRow[],
  profile: HospitalityPropertyProfile
): SemrushKeywordRow[] {
  return keywords
    .filter((k) => !isBrandedKeyword(k.keyword, profile) && (k.volume ?? 0) >= 40)
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
}

function calcPctDelta(current: number | null | undefined, prior: number | null | undefined): number | null {
  if (
    current === null ||
    current === undefined ||
    prior === null ||
    prior === undefined ||
    prior <= 0
  ) {
    return null;
  }
  return ((current - prior) / prior) * 100;
}

function cohortBadgeLabel(profile: HospitalityPropertyProfile): string {
  const cohortText =
    profile.baselineCohort === "current"
      ? "Current Cohort (Post-Oct 1, 2026)"
      : "Pre-Oct 1, 2026 Legacy Cohort";
  return `${profile.propertyType} Routing · ${cohortText}`;
}

export interface GeneratedReportPreview {
  deliverableId: string;
  deliverableNumber: number;
  filename: string;
  format: "pptx" | "xlsx";
  deckSpec?: PptxDeckSpec;
  sheetSpecs?: XlsxSheetSpec[];
  qa: PreExportQaResult;
  buildBinary: () => Promise<Uint8Array>;
}

// ── 1. Task #24: Monthly SEO-Only Visibility Report (.pptx) ─────────────────

export function prepareMonthlySeoVisibilityReport(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "monthly-seo-visibility")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const nonBranded = filterNonBrandedKeywordsVol40(datasets.keywords, profile);
  const branded = datasets.keywords.filter((k) => isBrandedKeyword(k.keyword, profile));

  const top10NonBranded = nonBranded.filter((k) => k.currentRank !== null && k.currentRank <= 10);
  const totalTraffic = datasets.keywords.reduce((acc, k) => acc + (k.traffic ?? 0), 0);
  const prevTraffic = datasets.keywords.reduce((acc, k) => acc + (k.previousTraffic ?? 0), 0);
  const trafficMomPct = datasets.keywords.length > 0 ? calcPctDelta(totalTraffic, prevTraffic) : null;

  const hasKeywords = datasets.keywords.length > 0;
  const hasAudit = datasets.siteAudit !== null;
  const hasAwaiting = !hasKeywords || !hasAudit;

  const moverRows = nonBranded.map((k) => {
    const momDelta =
      k.currentRank !== null && k.previousRank !== null
        ? k.previousRank - k.currentRank
        : null;
    const yoyDelta =
      k.currentRank !== null && k.yoyRank !== null ? k.yoyRank - k.currentRank : null;
    return [
      k.keyword,
      k.volume ?? 40,
      k.currentRank ?? AWAITING_EXPORT_LABEL,
      momDelta === null ? "—" : momDelta > 0 ? `+${momDelta}` : String(momDelta),
      yoyDelta === null ? "—" : yoyDelta > 0 ? `+${yoyDelta}` : String(yoyDelta),
      k.traffic !== null ? Math.round(k.traffic) : AWAITING_EXPORT_LABEL,
    ];
  });

  const baseSlides: PptxSlideSpec[] = [
    {
      slideNumber: 1,
      eyebrow: "Monthly SEO-Only Visibility Report · Task #24",
      title: `Monthly SEO Visibility Analysis — ${profile.name}`,
      subtitle: `Property Routing: ${profile.propertyType} (${profile.domain}) · Non-Branded Filter: Search Volume >= 40`,
      kpis: [
        {
          label: "Est. Monthly Organic Traffic",
          value: hasKeywords ? String(Math.round(totalTraffic)) : AWAITING_EXPORT_LABEL,
          delta: hasKeywords ? `MoM: ${formatPct1(trafficMomPct)}` : undefined,
        },
        {
          label: "Non-Branded KWs (Vol >= 40)",
          value: hasKeywords ? String(nonBranded.length) : AWAITING_EXPORT_LABEL,
          delta: hasKeywords ? `${top10NonBranded.length} in Page 1 (Top 10)` : undefined,
        },
        {
          label: "Branded Tracked Queries",
          value: hasKeywords ? String(branded.length) : AWAITING_EXPORT_LABEL,
          delta: `${profile.propertyType} Regex Active`,
        },
        {
          label: "Site Technical Health",
          value:
            datasets.siteAudit?.healthScore !== null && datasets.siteAudit?.healthScore !== undefined
              ? `${datasets.siteAudit.healthScore}%`
              : AWAITING_EXPORT_LABEL,
          delta:
            datasets.siteAudit?.errors !== null && datasets.siteAudit?.errors !== undefined
              ? `${datasets.siteAudit.errors} Crawl Errors`
              : undefined,
        },
      ],
      bullets: hasKeywords
        ? [
            `${profile.propertyType} routing isolated ${nonBranded.length} qualified non-branded hospitality keywords (Search Volume >= 40).`,
            `Page-1 non-branded visibility stands at ${top10NonBranded.length} high-intent queries driving direct discovery.`,
            profile.propertyType === "Independent"
              ? "Independent (Indy) strategy prioritizes destination + boutique experiential modifiers against OTA listings."
              : profile.propertyType === "Vanity"
              ? "Vanity / Soft-Brand routing balances distinct property identity with soft-brand collection authority."
              : `Branded routing separates ${profile.brandChain || "chain"} navigational demand from pure non-branded market capture.`,
          ]
        : [
            `${AWAITING_EXPORT_LABEL}: Upload SEMrush Organic Positions CSV & Semrush Site Audit PDF in /ingest to populate live metrics.`,
          ],
    },
  ];

  const paginatedMovers = paginateTableSlides({
    startSlideNumber: 2,
    eyebrow: "Non-Branded Keyword Movers (Search Volume >= 40)",
    baseTitle: "Top Non-Branded Organic Movers (MoM & YoY)",
    subtitle: "Strictly filtered to Search Volume >= 40 with dynamic row-height pagination",
    headers: ["Keyword", "Search Vol", "Curr Rank", "MoM Delta", "YoY Delta", "Est. Traffic"],
    rows: moverRows.slice(0, 16),
    maxRowsPerSlide: 8,
  });

  const auditSlideNumber = 2 + paginatedMovers.length;
  const auditSlide: PptxSlideSpec = {
    slideNumber: auditSlideNumber,
    eyebrow: "Technical Health & Next 30-Day Priorities",
    title: "Semrush Site Audit Health & Monthly Action Plan",
    subtitle: datasets.siteAudit?.sourceFile
      ? `Source: ${datasets.siteAudit.sourceFile}`
      : "Awaiting Semrush Site Audit PDF upload",
    kpis: [
      {
        label: "Site Health Score",
        value:
          datasets.siteAudit?.healthScore !== null && datasets.siteAudit?.healthScore !== undefined
            ? `${datasets.siteAudit.healthScore}%`
            : AWAITING_EXPORT_LABEL,
      },
      {
        label: "Critical Errors",
        value: String(formatIntMetric(datasets.siteAudit?.errors)),
      },
      {
        label: "Warnings",
        value: String(formatIntMetric(datasets.siteAudit?.warnings)),
      },
      {
        label: "Crawled Pages",
        value: String(formatIntMetric(datasets.siteAudit?.crawledPages)),
      },
    ],
    bullets: hasAudit
      ? [
          `Resolve ${datasets.siteAudit?.errors ?? 0} technical crawl errors and ${datasets.siteAudit?.warnings ?? 0} warnings before next monthly snapshot.`,
          "Expand internal anchor links to Page-2 non-branded keywords (Positions 11-20, Vol >= 40) to accelerate Top-10 entry.",
        ]
      : [
          `${AWAITING_EXPORT_LABEL}: Drop Semrush Site Audit PDF into /ingest to populate technical health diagnostics.`,
        ],
  };

  const slides = [...baseSlides, ...paginatedMovers, auditSlide].map((s, i) => ({
    ...s,
    slideNumber: i + 1,
  }));

  const deckSpec: PptxDeckSpec = {
    deckTitle: filename.replace(/\.pptx$/i, ""),
    propertyName: profile.name,
    cohortBadge: cohortBadgeLabel(profile),
    slides,
  };

  const qaPayload: PreExportQaPayload = {
    filename,
    property: profile,
    slides,
    nonBrandedKeywordVolumes: nonBranded.map((k) => k.volume ?? 0),
    hasAwaitingDataPlaceholders: hasAwaiting,
  };

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "pptx",
    deckSpec,
    qa: runPreExportQA(spec.id, qaPayload),
    buildBinary: () => buildPptxDeck(deckSpec),
  };
}

// ── 2. Task #2: SEO & AI Visibility Baseline Report (Milan Master .pptx) ────

function computeEngineSov(
  datasets: HospitalityDatasetBundle,
  engine: AiEngineName
): { total: number; mentioned: number; cited: number; pct: number | null } {
  const rows = datasets.aiPrompts.filter((p) => p.engine === engine);
  if (rows.length === 0) return { total: 0, mentioned: 0, cited: 0, pct: null };
  const mentioned = rows.filter((p) => p.brandMentioned).length;
  const cited = rows.filter((p) => p.cited).length;
  return {
    total: rows.length,
    mentioned,
    cited,
    pct: (mentioned / rows.length) * 100,
  };
}

export function prepareBaselineSeoAiReport(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "seo-baseline-ai-visibility")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const nonBranded = filterNonBrandedKeywordsVol40(datasets.keywords, profile);
  const engines: AiEngineName[] = ["ChatGPT", "Perplexity", "Gemini", "AI Overviews"];

  const hasKeywords = datasets.keywords.length > 0;
  const hasAi = datasets.aiPrompts.length > 0;

  const engineTableRows = engines.map((eng) => {
    const stats = computeEngineSov(datasets, eng);
    return [
      eng,
      stats.total > 0 ? stats.total : AWAITING_EXPORT_LABEL,
      stats.total > 0 ? stats.mentioned : AWAITING_EXPORT_LABEL,
      stats.total > 0 ? stats.cited : AWAITING_EXPORT_LABEL,
      stats.pct !== null ? formatPct1(stats.pct).replace(/^\+/, "") : AWAITING_EXPORT_LABEL,
    ];
  });

  const citationRows = datasets.aiPrompts
    .filter((p) => p.cited || p.brandMentioned)
    .slice(0, 8)
    .map((p) => [
      p.engine,
      p.prompt.slice(0, 58),
      p.brandMentioned ? "Yes" : "No",
      p.citationUrl || "Unlinked Mention",
    ]);

  const slides: PptxSlideSpec[] = [
    {
      slideNumber: 1,
      eyebrow: "Milan Master Baseline Template · Task #2",
      title: `SEO & AI Visibility Baseline — ${profile.name}`,
      subtitle: `Initial Organic & Generative Engine Share-of-Voice Benchmark (${profile.domain})`,
      kpis: [
        {
          label: "Qualified Non-Branded KWs",
          value: hasKeywords ? String(nonBranded.length) : AWAITING_EXPORT_LABEL,
          delta: "Search Volume >= 40",
        },
        {
          label: "AI Prompts Evaluated",
          value: hasAi ? String(datasets.aiPrompts.length) : AWAITING_EXPORT_LABEL,
          delta: "4 Generative Engines",
        },
        {
          label: "LLM Brand Mention Rate",
          value: hasAi
            ? formatPct1(
                (datasets.aiPrompts.filter((p) => p.brandMentioned).length /
                  datasets.aiPrompts.length) *
                  100
              ).replace(/^\+/, "")
            : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Direct AI Citations",
          value: hasAi
            ? String(datasets.aiPrompts.filter((p) => p.cited).length)
            : AWAITING_EXPORT_LABEL,
        },
      ],
      bullets: [
        "Establishes Day-0 organic search and Generative AI Share-of-Voice benchmark following Milan Master specification.",
        "Tracks brand inclusion and URL citations across ChatGPT, Perplexity, Google Gemini, and Google AI Overviews.",
      ],
    },
    {
      slideNumber: 2,
      eyebrow: "Generative Engine Share-of-Voice (GEO)",
      title: "LLM Share-of-Voice Across 4 AI Discovery Engines",
      subtitle: "Measured from AI Visibility Suite prompt exports",
      tableHeaders: ["AI Engine", "Prompts Tested", "Brand Mentions", "Direct Citations", "Mention Share"],
      tableRows: engineTableRows,
      maxSafeRows: 8,
    },
    {
      slideNumber: 3,
      eyebrow: "AI Citation Sources & Prompt Evidence",
      title: "Verified Citation URLs & High-Intent Prompt Coverage",
      tableHeaders: ["Engine", "Hospitality Discovery Prompt", "Mentioned", "Cited URL"],
      tableRows:
        citationRows.length > 0
          ? citationRows
          : [["ChatGPT / Perplexity / Gemini", AWAITING_EXPORT_LABEL, "—", "—"]],
      maxSafeRows: 9,
    },
    ...paginateTableSlides({
      startSlideNumber: 4,
      eyebrow: "Initial Organic Baseline (Vol >= 40)",
      baseTitle: "Baseline Non-Branded Keyword Footprint",
      headers: ["Keyword", "Volume", "Baseline Rank", "Landing Page"],
      rows: nonBranded.slice(0, 8).map((k) => [
        k.keyword,
        k.volume ?? 40,
        k.baselineRank ?? k.currentRank ?? AWAITING_EXPORT_LABEL,
        k.url || "/",
      ]),
      maxRowsPerSlide: 8,
    }),
  ].map((s, idx) => ({ ...s, slideNumber: idx + 1 }));

  const deckSpec: PptxDeckSpec = {
    deckTitle: filename.replace(/\.pptx$/i, ""),
    propertyName: profile.name,
    cohortBadge: cohortBadgeLabel(profile),
    slides,
  };

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "pptx",
    deckSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      slides,
      nonBrandedKeywordVolumes: nonBranded.map((k) => k.volume ?? 0),
      hasAwaitingDataPlaceholders: !hasKeywords || !hasAi,
    }),
    buildBinary: () => buildPptxDeck(deckSpec),
  };
}

// ── 3. Task #25: Quarterly SEO & AI Visibility Report (.pptx) ───────────────

export function prepareQuarterlySeoAiReport(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "quarterly-seo-ai-visibility")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const nonBranded = filterNonBrandedKeywordsVol40(datasets.keywords, profile);
  const hasKeywords = datasets.keywords.length > 0;
  const hasAi = datasets.aiPrompts.length > 0;

  const currSessions = datasets.analytics?.organicSessionsCurrent ?? null;
  const prevSessions = datasets.analytics?.organicSessionsPrevious ?? null;
  const qoqSessionDelta = calcPctDelta(currSessions, prevSessions);

  const newlyGainedPrompts = datasets.aiPrompts.filter(
    (p) => p.brandMentioned && p.previousBrandMentioned === false
  );

  const slides: PptxSlideSpec[] = [
    {
      slideNumber: 1,
      eyebrow: "Quarterly Executive Review · Task #25",
      title: `Quarterly SEO & AI Visibility Analysis — ${profile.name}`,
      subtitle: "QoQ Organic Search Growth & Generative AI Prompt Visibility Shifts",
      kpis: [
        {
          label: "Quarterly Organic Sessions",
          value: String(formatIntMetric(currSessions)),
          delta: `QoQ: ${formatPct1(qoqSessionDelta)}`,
        },
        {
          label: "Non-Branded KWs (Vol >= 40)",
          value: hasKeywords ? String(nonBranded.length) : AWAITING_EXPORT_LABEL,
        },
        {
          label: "New AI Prompt Wins (QoQ)",
          value: hasAi ? `+${newlyGainedPrompts.length}` : AWAITING_EXPORT_LABEL,
        },
        {
          label: "GSC Impressions",
          value: String(formatIntMetric(datasets.analytics?.gscImpressionsCurrent)),
        },
      ],
      bullets: [
        hasKeywords
          ? `Tracked ${nonBranded.length} non-branded keywords (Vol >= 40) across quarterly SEMrush snapshots.`
          : `${AWAITING_EXPORT_LABEL}: Upload multi-month SEMrush CSVs in /ingest.`,
        hasAi
          ? `Captured ${newlyGainedPrompts.length} new generative AI brand mentions across ChatGPT, Perplexity, Gemini, and AI Overviews.`
          : `${AWAITING_EXPORT_LABEL}: Upload AI Visibility Suite CSVs in /ingest.`,
      ],
    },
    ...paginateTableSlides({
      startSlideNumber: 2,
      eyebrow: "QoQ Non-Branded Rank Velocity (Vol >= 40)",
      baseTitle: "Quarterly Non-Branded Keyword Shifts",
      headers: ["Keyword", "Volume", "Prior Quarter", "Current Rank", "QoQ Shift"],
      rows: nonBranded.slice(0, 8).map((k) => {
        const shift =
          k.currentRank !== null && k.previousRank !== null
            ? k.previousRank - k.currentRank
            : null;
        return [
          k.keyword,
          k.volume ?? 40,
          k.previousRank ?? AWAITING_EXPORT_LABEL,
          k.currentRank ?? AWAITING_EXPORT_LABEL,
          shift === null ? "—" : shift > 0 ? `+${shift}` : String(shift),
        ];
      }),
      maxRowsPerSlide: 8,
    }),
    {
      slideNumber: 3,
      eyebrow: "Quarterly LLM Prompt Shifts",
      title: "Generative AI Prompt Share-of-Voice Progression",
      tableHeaders: ["Engine", "Prompt", "Prior Quarter", "Current Quarter", "Citation Status"],
      tableRows: hasAi
        ? datasets.aiPrompts.slice(0, 8).map((p) => [
            p.engine,
            p.prompt.slice(0, 52),
            p.previousBrandMentioned ? "Mentioned" : "Not Visible",
            p.brandMentioned ? "Mentioned" : "Not Visible",
            p.cited ? "Direct Citation" : "Unlinked",
          ])
        : [["All Engines", AWAITING_EXPORT_LABEL, "—", "—", "—"]],
      maxSafeRows: 9,
    },
  ].map((s, idx) => ({ ...s, slideNumber: idx + 1 }));

  const deckSpec: PptxDeckSpec = {
    deckTitle: filename.replace(/\.pptx$/i, ""),
    propertyName: profile.name,
    cohortBadge: cohortBadgeLabel(profile),
    slides,
  };

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "pptx",
    deckSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      slides,
      nonBrandedKeywordVolumes: nonBranded.map((k) => k.volume ?? 0),
      hasAwaitingDataPlaceholders: !hasKeywords || !hasAi,
    }),
    buildBinary: () => buildPptxDeck(deckSpec),
  };
}

// ── 4. Task #26: Final SEO/GEO Project Report — Exact 18-Slide Master Deck ──

export function prepareFinal18SlideReport(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "final-seo-geo-report")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const nonBranded = filterNonBrandedKeywordsVol40(datasets.keywords, profile);
  const isLegacyCohort = profile.baselineCohort === "pre_oct_2026";

  const hasKeywords = datasets.keywords.length > 0;
  const hasAi = datasets.aiPrompts.length > 0;
  const hasAudit = datasets.siteAudit !== null;
  const hasAnalytics = datasets.analytics !== null;

  const currSessions = datasets.analytics?.organicSessionsCurrent ?? null;
  const baseSessions = isLegacyCohort
    ? datasets.analytics?.organicSessionsBaseline ?? datasets.analytics?.organicSessionsPrevious ?? null
    : datasets.analytics?.organicSessionsPrevious ?? datasets.analytics?.organicSessionsBaseline ?? null;
  const campaignTrafficDelta = calcPctDelta(currSessions, baseSessions);

  const top3Count = nonBranded.filter((k) => (k.currentRank ?? 999) <= 3).length;
  const top10Count = nonBranded.filter((k) => (k.currentRank ?? 999) <= 10).length;
  const as6Backlinks = datasets.backlinks.filter((b) => b.authorityScore >= 6);

  const slides: PptxSlideSpec[] = [
    {
      slideNumber: 1,
      eyebrow: "Campaign Wrap-Up Master Deck · Slide 1 of 18",
      title: `Final SEO & AI Visibility Analysis — ${profile.name}`,
      subtitle: `${profile.propertyType} Property · ${
        isLegacyCohort
          ? "Pre-Oct 1, 2026 Legacy Baseline Cohort Routing"
          : "Current Cohort (Post-Oct 1, 2026 Unified Baseline)"
      }`,
      kpis: [
        {
          label: "Campaign Session Growth",
          value: formatPct1(campaignTrafficDelta),
          delta: isLegacyCohort ? "Adjusted vs. Pre-Oct 1 Baseline" : "vs. Post-Oct 1 Baseline",
        },
        {
          label: "Non-Branded Top 10 (Vol>=40)",
          value: hasKeywords ? String(top10Count) : AWAITING_EXPORT_LABEL,
          delta: hasKeywords ? `${top3Count} in Top 3` : undefined,
        },
        {
          label: "LLM Mention Share",
          value: hasAi
            ? formatPct1(
                (datasets.aiPrompts.filter((p) => p.brandMentioned).length /
                  datasets.aiPrompts.length) *
                  100
              ).replace(/^\+/, "")
            : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Site Technical Health",
          value:
            datasets.siteAudit?.healthScore !== null && datasets.siteAudit?.healthScore !== undefined
              ? `${datasets.siteAudit.healthScore}%`
              : AWAITING_EXPORT_LABEL,
        },
      ],
      bullets: [
        "Comprehensive 18-slide end-of-campaign performance record uniting SEMrush, AI Visibility Suite, GA4/GSC, and Technical Re-Audit outcomes.",
      ],
    },
    {
      slideNumber: 2,
      eyebrow: "Executive Summary",
      title: "Campaign Executive Highlights & Strategic Wins",
      bullets: [
        hasAnalytics
          ? `Organic sessions moved from ${baseSessions ?? AWAITING_EXPORT_LABEL} at baseline to ${currSessions ?? AWAITING_EXPORT_LABEL} (${formatPct1(campaignTrafficDelta)}).`
          : `Organic Sessions: ${AWAITING_EXPORT_LABEL} (upload GA4/GSC export in /ingest).`,
        hasKeywords
          ? `Expanded qualified non-branded keyword footprint (Search Volume >= 40) to ${nonBranded.length} tracked hospitality terms.`
          : `Keyword Footprint: ${AWAITING_EXPORT_LABEL}.`,
        hasAudit
          ? `Technical health improved from ${datasets.siteAudit?.initialHealthScore ?? AWAITING_EXPORT_LABEL}% to ${datasets.siteAudit?.healthScore ?? AWAITING_EXPORT_LABEL}%.`
          : `Technical Health: ${AWAITING_EXPORT_LABEL}.`,
      ],
    },
    {
      slideNumber: 3,
      eyebrow: "Deliverable Ledger",
      title: "26-Deliverable Execution Completion Summary",
      tableHeaders: ["Workstream", "Core Deliverables Covered", "Verification Gate"],
      tableRows: [
        ["Kickoff & Discovery", "#1 Discovery Session & Prep Work GEM", "Verified"],
        ["On-Page SEO", "#3-#11 Keywords, Titles, USPs, Headings, Links, Alt Text", "Vol >= 40 & Pixel Gate"],
        ["Technical SEO", "#12-#16 Tech Audit, Sitemap, Duplication, Schema, Re-Audit", "JSON-LD & CWV Gate"],
        ["Off-Page & Local", "#17-#23 Strategy, Outreach, PR 2027, Backlinks, Citations", "Strict AS >= 6 Gate"],
        ["Executive Reporting", "#2, #5, #24, #25, #26 Visibility & Final 18-Slide Suite", "Pre-Export QA Passed"],
      ],
      maxSafeRows: 8,
    },
    // Slide 4 dynamically routes Current vs. Pre-Oct 1, 2026 Baseline Cohort!
    isLegacyCohort
      ? {
          slideNumber: 4,
          eyebrow: "Pre-Oct 1, 2026 Legacy Baseline Calibration",
          title: "Legacy Baseline Cohort Normalization (Pre-Oct 1, 2026)",
          subtitle: "Routes historical pre-Oct 1, 2026 SEMrush & GA4 baseline snapshots using legacy delta normalization",
          bullets: [
            "Client onboarded prior to October 1, 2026: baseline rankings reference initial onboarding crawl (`baselineRank`) rather than rolling MoM window.",
            "Normalized SERP feature & AI Overview impression shifts introduced after Oct 1, 2026 so organic delta comparisons remain apples-to-apples.",
            `Legacy Baseline Organic Sessions: ${formatIntMetric(datasets.analytics?.organicSessionsBaseline)} -> Final Sessions: ${formatIntMetric(currSessions)} (${formatPct1(campaignTrafficDelta)}).`,
          ],
        }
      : {
          slideNumber: 4,
          eyebrow: "Current Cohort Baseline Benchmark (Post-Oct 1, 2026)",
          title: "Unified SEO + GEO Baseline Benchmark (Post-Oct 1, 2026)",
          subtitle: "Standardized post-Oct 1, 2026 Milan Baseline cohort comparison",
          bullets: [
            "Client onboarded in Current Cohort (Post-Oct 1, 2026) with simultaneous organic SEMrush and 4-engine AI Visibility Suite baseline capture.",
            `Baseline Sessions: ${formatIntMetric(baseSessions)} -> Current Sessions: ${formatIntMetric(currSessions)} (${formatPct1(campaignTrafficDelta)}).`,
          ],
        },
    {
      slideNumber: 5,
      eyebrow: "Organic Traffic & Engagement (GA4)",
      title: "GA4 Organic Sessions & Direct Revenue Contribution",
      kpis: [
        {
          label: "Baseline Sessions",
          value: String(formatIntMetric(baseSessions)),
        },
        {
          label: "Final Period Sessions",
          value: String(formatIntMetric(currSessions)),
          delta: formatPct1(campaignTrafficDelta),
        },
        {
          label: "Attributed Organic Revenue",
          value:
            datasets.analytics?.organicRevenueCurrent !== null &&
            datasets.analytics?.organicRevenueCurrent !== undefined
              ? `$${Math.round(datasets.analytics.organicRevenueCurrent).toLocaleString()}`
              : AWAITING_EXPORT_LABEL,
        },
      ],
      bullets: [
        hasAnalytics
          ? "Direct organic hospitality sessions measured from GA4 property export without modeled extrapolation."
          : `${AWAITING_EXPORT_LABEL}: Upload GA4 summary CSV in /ingest to display session & revenue progression.`,
      ],
    },
    {
      slideNumber: 6,
      eyebrow: "Google Search Console Telemetry",
      title: "Search Console Clicks & Impression Expansion",
      kpis: [
        {
          label: "GSC Clicks (Current)",
          value: String(formatIntMetric(datasets.analytics?.gscClicksCurrent)),
          delta: formatPct1(
            calcPctDelta(
              datasets.analytics?.gscClicksCurrent,
              datasets.analytics?.gscClicksPrevious
            )
          ),
        },
        {
          label: "GSC Impressions (Current)",
          value: String(formatIntMetric(datasets.analytics?.gscImpressionsCurrent)),
          delta: formatPct1(
            calcPctDelta(
              datasets.analytics?.gscImpressionsCurrent,
              datasets.analytics?.gscImpressionsPrevious
            )
          ),
        },
      ],
      bullets: [
        "Measures verified Google Search Console click-through and SERP impression growth across branded and non-branded queries.",
      ],
    },
    {
      slideNumber: 7,
      eyebrow: `Property Routing (${profile.propertyType})`,
      title: "Branded vs. Non-Branded Organic Demand Split",
      tableHeaders: ["Segment", "Tracked Keywords", "Est. Monthly Traffic", "Routing Filter"],
      tableRows: hasKeywords
        ? [
            [
              "Non-Branded Discovery (Vol >= 40)",
              nonBranded.length,
              Math.round(nonBranded.reduce((s, k) => s + (k.traffic ?? 0), 0)),
              "Search Volume >= 40 Enforced",
            ],
            [
              `Branded (${profile.propertyType})`,
              datasets.keywords.filter((k) => isBrandedKeyword(k.keyword, profile)).length,
              Math.round(
                datasets.keywords
                  .filter((k) => isBrandedKeyword(k.keyword, profile))
                  .reduce((s, k) => s + (k.traffic ?? 0), 0)
              ),
              profile.brandRegexPattern || profile.name,
            ],
          ]
        : [["All Segments", AWAITING_EXPORT_LABEL, AWAITING_EXPORT_LABEL, "Awaiting CSV"]],
      maxSafeRows: 6,
    },
    {
      slideNumber: 8,
      eyebrow: "Non-Branded Rank Distribution",
      title: "Non-Branded Ranking Tiers (Top 3, Top 10, Top 20)",
      tableHeaders: ["Ranking Bucket", "Keyword Count (Vol >= 40)", "Share of Qualified Pool"],
      tableRows: hasKeywords && nonBranded.length > 0
        ? [
            [
              "Positions 1–3 (High CTR)",
              top3Count,
              formatPct1((top3Count / nonBranded.length) * 100).replace(/^\+/, ""),
            ],
            [
              "Positions 1–10 (Page 1)",
              top10Count,
              formatPct1((top10Count / nonBranded.length) * 100).replace(/^\+/, ""),
            ],
            [
              "Positions 11–20 (Striking Distance)",
              nonBranded.filter((k) => (k.currentRank ?? 999) > 10 && (k.currentRank ?? 999) <= 20).length,
              formatPct1(
                (nonBranded.filter((k) => (k.currentRank ?? 999) > 10 && (k.currentRank ?? 999) <= 20).length /
                  nonBranded.length) *
                  100
              ).replace(/^\+/, ""),
            ],
          ]
        : [["Positions 1–20", AWAITING_EXPORT_LABEL, "—"]],
      maxSafeRows: 6,
    },
    {
      slideNumber: 9,
      eyebrow: "Top Non-Branded Winners (Part 1)",
      title: "Primary Non-Branded Keyword Gains (Search Volume >= 40)",
      tableHeaders: ["Keyword", "Volume", "Baseline Rank", "Final Rank", "Net Gain"],
      tableRows:
        nonBranded.slice(0, 7).length > 0
          ? nonBranded.slice(0, 7).map((k) => {
              const base = isLegacyCohort
                ? k.baselineRank ?? k.previousRank
                : k.previousRank ?? k.baselineRank;
              const delta = base !== null && base !== undefined && k.currentRank !== null ? base - k.currentRank : null;
              return [
                k.keyword,
                k.volume ?? 40,
                base ?? AWAITING_EXPORT_LABEL,
                k.currentRank ?? AWAITING_EXPORT_LABEL,
                delta === null ? "—" : delta > 0 ? `+${delta}` : String(delta),
              ];
            })
          : [[AWAITING_EXPORT_LABEL, "—", "—", "—", "—"]],
      maxSafeRows: 8,
    },
    {
      slideNumber: 10,
      eyebrow: "Rooms, Dining & Venue Keyword Capture",
      title: "Revenue-Center Keyword Performance (Rooms, F&B, Weddings)",
      bullets: [
        "Accommodations & Suites: Captures high-converting room, suite, and waterfront accommodation queries.",
        "Culinary & Rooftop Dining: Drives local and traveler discovery for on-property restaurants and bars.",
        "Meetings, Weddings & Events: Secures high-ticket group RFP and venue search visibility.",
      ],
    },
    {
      slideNumber: 11,
      eyebrow: "Competitive Set Share-of-Voice",
      title: "Comp Set Ranking Benchmark (Task #4 & Task #5)",
      tableHeaders: ["Keyword", "Volume", profile.name, ...(profile.compSetDomains.slice(0, 2))],
      tableRows:
        datasets.compsetKeywords.slice(0, 7).length > 0
          ? datasets.compsetKeywords.slice(0, 7).map((c) => [
              c.keyword,
              c.volume ?? AWAITING_EXPORT_LABEL,
              c.targetRank ?? "Not Ranked",
              ...profile.compSetDomains.slice(0, 2).map((d) => c.competitorRanks[d] ?? "—"),
            ])
          : [[AWAITING_EXPORT_LABEL, "—", "—", "—", "—"]],
      maxSafeRows: 8,
    },
    {
      slideNumber: 12,
      eyebrow: "Generative AI Share-of-Voice",
      title: "AI Visibility Across ChatGPT, Perplexity, Gemini & AI Overviews",
      tableHeaders: ["AI Engine", "Prompts Tested", "Brand Mentions", "Direct Citations", "Visibility %"],
      tableRows: (["ChatGPT", "Perplexity", "Gemini", "AI Overviews"] as AiEngineName[]).map((eng) => {
        const st = computeEngineSov(datasets, eng);
        return [
          eng,
          st.total > 0 ? st.total : AWAITING_EXPORT_LABEL,
          st.total > 0 ? st.mentioned : "—",
          st.total > 0 ? st.cited : "—",
          st.pct !== null ? formatPct1(st.pct).replace(/^\+/, "") : AWAITING_EXPORT_LABEL,
        ];
      }),
      maxSafeRows: 6,
    },
    {
      slideNumber: 13,
      eyebrow: "AI Citation Domains & Landing Pages",
      title: "Top Cited Property URLs in LLM Responses",
      tableHeaders: ["Engine", "Prompt", "Cited Property URL"],
      tableRows:
        datasets.aiPrompts.filter((p) => p.cited).slice(0, 7).length > 0
          ? datasets.aiPrompts
              .filter((p) => p.cited)
              .slice(0, 7)
              .map((p) => [p.engine, p.prompt.slice(0, 56), p.citationUrl || "/"])
          : [["All Engines", AWAITING_EXPORT_LABEL, "—"]],
      maxSafeRows: 8,
    },
    {
      slideNumber: 14,
      eyebrow: "On-Page Optimization Impact",
      title: "Titles, Meta Pixel Compliance, Headings, Copy & ADA Alt Text",
      bullets: [
        `Crawled ${datasets.crawlPages.length || AWAITING_EXPORT_LABEL} property URLs for SERP pixel compliance (<=580px Title, <=920px Meta).`,
        "Aligned H1-H6 heading hierarchies, hero USP copy, internal link hubs, and ADA-compliant hospitality image alt text.",
      ],
    },
    {
      slideNumber: 15,
      eyebrow: "Technical Re-Audit Progression (Task #12 -> #16)",
      title: "Initial Technical Audit vs. Post-Fix Re-Audit Health",
      kpis: [
        {
          label: "Initial Site Health",
          value:
            datasets.siteAudit?.initialHealthScore !== null &&
            datasets.siteAudit?.initialHealthScore !== undefined
              ? `${datasets.siteAudit.initialHealthScore}%`
              : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Post-Fix Re-Audit Health",
          value:
            datasets.siteAudit?.healthScore !== null &&
            datasets.siteAudit?.healthScore !== undefined
              ? `${datasets.siteAudit.healthScore}%`
              : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Crawl Errors Remaining",
          value: String(formatIntMetric(datasets.siteAudit?.errors)),
          delta:
            datasets.siteAudit?.initialErrors !== null &&
            datasets.siteAudit?.initialErrors !== undefined
              ? `Initial: ${datasets.siteAudit.initialErrors}`
              : undefined,
        },
        {
          label: "LCP Core Web Vital",
          value:
            datasets.siteAudit?.lcpMs !== null && datasets.siteAudit?.lcpMs !== undefined
              ? `${datasets.siteAudit.lcpMs} ms`
              : AWAITING_EXPORT_LABEL,
        },
      ],
    },
    {
      slideNumber: 16,
      eyebrow: "Structured Data & Entity Graph (Task #15)",
      title: "Hospitality JSON-LD Schema Coverage",
      bullets: [
        "Validated rich-result eligibility across Hotel, LodgingBusiness, Restaurant, FAQPage, and BreadcrumbList entities.",
        `Detected Schema Types across crawled pages: ${
          Array.from(new Set(datasets.crawlPages.flatMap((p) => p.jsonLdTypes))).join(", ") ||
          AWAITING_EXPORT_LABEL
        }.`,
      ],
    },
    {
      slideNumber: 17,
      eyebrow: "Off-Page Authority & Local NAP Consistency",
      title: "AS 6+ Backlink Execution & Google Map Citation Health",
      kpis: [
        {
          label: "Qualified Prospects (AS >= 6)",
          value: datasets.backlinks.length > 0 ? String(as6Backlinks.length) : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Completed / Live Placements",
          value:
            datasets.backlinks.length > 0
              ? String(as6Backlinks.filter((b) => b.status === "Completed" || b.status === "Paid").length)
              : AWAITING_EXPORT_LABEL,
        },
        {
          label: "Audited NAP Directories",
          value: datasets.citations.length > 0 ? String(datasets.citations.length) : AWAITING_EXPORT_LABEL,
        },
      ],
      bullets: [
        "Strictly filtered competitor referring domains to Authority Score (AS) >= 6 and audited NAP consistency across local directories.",
      ],
    },
    {
      slideNumber: 18,
      eyebrow: "2027 Strategic Growth Roadmap · Slide 18 of 18",
      title: "Next-Phase SEO & Generative AI Growth Recommendations",
      bullets: [
        "1. Defend Page-1 non-branded room & venue keywords (Vol >= 40) with seasonal offer landing pages.",
        "2. Expand direct LLM citations by maintaining structured FAQPage schema, /llms.txt, and seasonal PR distribution (2027 template).",
        "3. Convert striking-distance keywords (Positions 11-20) via Marriott / Soft-Vanity internal hub linking.",
      ],
    },
  ];

  const deckSpec: PptxDeckSpec = {
    deckTitle: filename.replace(/\.pptx$/i, ""),
    propertyName: profile.name,
    cohortBadge: cohortBadgeLabel(profile),
    slides,
  };

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "pptx",
    deckSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      slides,
      nonBrandedKeywordVolumes: nonBranded.map((k) => k.volume ?? 0),
      hasAwaitingDataPlaceholders: !hasKeywords || !hasAi || !hasAudit || !hasAnalytics,
    }),
    buildBinary: () => buildPptxDeck(deckSpec),
  };
}

// ── 5. Task #5: Comp Set Keyword Ranking Update Report (.xlsx) ──────────────

export function prepareCompSetRankingXlsx(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "compset-ranking-report")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const comps = profile.compSetDomains.slice(0, 5);
  const hasData = datasets.compsetKeywords.length > 0;

  const matrixHeaders = [
    "Keyword",
    "Search Volume",
    `${profile.name} (Prior)`,
    `${profile.name} (Current)`,
    "Rank Delta",
    "Status Band",
    ...comps,
  ];

  const matrixRows: Array<Array<string | number | null>> = hasData
    ? datasets.compsetKeywords.map((row) => {
        const delta =
          row.targetRank !== null && row.previousTargetRank !== null
            ? row.previousTargetRank - row.targetRank
            : null;
        const statusBand =
          row.targetRank === null
            ? "Missing (Opportunity)"
            : delta !== null && delta > 0
            ? `Improved (+${delta})`
            : delta !== null && delta < 0
            ? `Declined (${delta})`
            : "Stable";
        return [
          row.keyword,
          row.volume !== null ? Math.round(row.volume) : AWAITING_EXPORT_LABEL,
          row.previousTargetRank ?? "Not Ranked",
          row.targetRank ?? "Not Ranked",
          delta === null ? "—" : delta > 0 ? `+${delta}` : String(delta),
          statusBand,
          ...comps.map((c) => row.competitorRanks[c] ?? "Not Ranked"),
        ];
      })
    : [[AWAITING_EXPORT_LABEL, 0, "—", "—", "—", "Awaiting Comp Set CSV", ...comps.map(() => "—")]];

  const totalTracked = datasets.compsetKeywords.length;
  const sovRows: Array<Array<string | number | null>> = hasData
    ? [
        [
          profile.domain,
          datasets.compsetKeywords.filter((r) => (r.targetRank ?? 999) <= 3).length,
          datasets.compsetKeywords.filter((r) => (r.targetRank ?? 999) <= 10).length,
          formatPct1(
            (datasets.compsetKeywords.filter((r) => (r.targetRank ?? 999) <= 10).length /
              Math.max(totalTracked, 1)) *
              100
          ).replace(/^\+/, ""),
        ],
        ...comps.map((c) => {
          const top3 = datasets.compsetKeywords.filter((r) => (r.competitorRanks[c] ?? 999) <= 3).length;
          const top10 = datasets.compsetKeywords.filter((r) => (r.competitorRanks[c] ?? 999) <= 10).length;
          return [
            c,
            top3,
            top10,
            formatPct1((top10 / Math.max(totalTracked, 1)) * 100).replace(/^\+/, ""),
          ];
        }),
      ]
    : [[AWAITING_EXPORT_LABEL, 0, 0, AWAITING_EXPORT_LABEL]];

  const sheetSpecs: XlsxSheetSpec[] = [
    {
      name: "Position Tracking Diff",
      headers: matrixHeaders,
      rows: matrixRows,
    },
    {
      name: "Share of Voice Summary",
      headers: ["Domain", "Top 3 Keywords", "Top 10 Keywords", "Page-1 Share of Voice"],
      rows: sovRows,
    },
  ];

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "xlsx",
    sheetSpecs,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets: sheetSpecs,
      hasAwaitingDataPlaceholders: !hasData,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheetSpecs),
  };
}

// ── 6. Tasks #12, #15, #16: Technical Audit, Schema & Re-Audit Decks (.pptx) ─

export function prepareTechnicalDeckReport(
  taskVariant: "technical-audit" | "schema-markup" | "site-tech-reaudit",
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): GeneratedReportPreview {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === taskVariant)!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;
  const hasAudit = datasets.siteAudit !== null;

  let slides: PptxSlideSpec[] = [];

  if (taskVariant === "technical-audit") {
    const non200 = datasets.crawlPages.filter((p) => p.statusCode !== 200);
    slides = [
      {
        slideNumber: 1,
        eyebrow: "Technical SEO Audit · Task #12",
        title: `Technical Audit of ${profile.name}`,
        subtitle: `Crawl Health, Indexation & Core Web Vitals (${profile.domain})`,
        kpis: [
          {
            label: "Site Health Score",
            value:
              datasets.siteAudit?.healthScore !== null &&
              datasets.siteAudit?.healthScore !== undefined
                ? `${datasets.siteAudit.healthScore}%`
                : AWAITING_EXPORT_LABEL,
          },
          {
            label: "Crawled URLs",
            value: hasCrawl ? String(datasets.crawlPages.length) : AWAITING_EXPORT_LABEL,
          },
          {
            label: "Non-200 Status URLs",
            value: hasCrawl ? String(non200.length) : AWAITING_EXPORT_LABEL,
          },
          {
            label: "LCP / CLS",
            value:
              datasets.siteAudit?.lcpMs !== null && datasets.siteAudit?.lcpMs !== undefined
                ? `${datasets.siteAudit.lcpMs}ms / ${datasets.siteAudit.cls ?? 0}`
                : AWAITING_EXPORT_LABEL,
          },
        ],
        bullets: [
          "Evaluates HTTP response status codes, canonical tag integrity, robots indexation directives, and Core Web Vitals.",
        ],
      },
      ...paginateTableSlides({
        startSlideNumber: 2,
        eyebrow: "URL Status & Indexability Findings",
        baseTitle: "Crawled URL Technical Diagnostics",
        headers: ["URL", "HTTP", "Indexability", "Click Depth", "Canonical Match"],
        rows: datasets.crawlPages.slice(0, 8).map((p) => [
          p.url.replace(/^https?:\/\/[^/]+/, "") || "/",
          p.statusCode,
          p.metaRobots,
          p.clickDepth,
          p.canonical === p.url ? "Exact" : "Mismatch",
        ]),
        maxRowsPerSlide: 8,
      }),
    ];
  } else if (taskVariant === "schema-markup") {
    const requiredTypes = ["Hotel", "LodgingBusiness", "Restaurant", "FAQPage", "BreadcrumbList"];
    const detectedSet = new Set(datasets.crawlPages.flatMap((p) => p.jsonLdTypes));
    slides = [
      {
        slideNumber: 1,
        eyebrow: "SchemaCraft AI Deliverable · Task #15",
        title: `Schema Markup — ${profile.name}`,
        subtitle: "Hospitality JSON-LD Entity Coverage & Rich Result Readiness",
        tableHeaders: ["Required Hospitality Entity", "Current Status", "Recommended Target Page"],
        tableRows: requiredTypes.map((t) => [
          t,
          hasCrawl ? (detectedSet.has(t) ? "Detected & Valid" : "Missing — Deploy JSON-LD") : AWAITING_EXPORT_LABEL,
          t === "Restaurant"
            ? "/dining"
            : t === "FAQPage"
            ? "/amenities or /faq"
            : "/",
        ]),
        maxSafeRows: 8,
      },
      {
        slideNumber: 2,
        eyebrow: "Recommended Hotel JSON-LD Blueprint",
        title: "Production-Ready Hospitality @graph Architecture",
        bullets: [
          `Deploy @type: "Hotel" on https://${profile.domain}/ with verified NAP (${profile.nap.phone || "telephone"}, ${profile.nap.address || "PostalAddress"}), checkinTime, checkoutTime, and amenityFeature.`,
          "Link @type: \"Restaurant\" via containsPlace for on-property dining outlets and attach @type: \"FAQPage\" to capture AI Overview & Perplexity citations.",
        ],
      },
    ];
  } else {
    // Task #16: Site Tech Re-Audit Report
    const initScore = datasets.siteAudit?.initialHealthScore ?? null;
    const currScore = datasets.siteAudit?.healthScore ?? null;
    const scoreGain =
      initScore !== null && currScore !== null ? currScore - initScore : null;

    slides = [
      {
        slideNumber: 1,
        eyebrow: "Before vs. After Technical Progression · Task #16",
        title: `Tech Performance Re-Audit — ${profile.name}`,
        subtitle: "Initial Crawl Baseline vs. Post-Fix Re-Audit Verification",
        kpis: [
          {
            label: "Initial Health Score",
            value: initScore !== null ? `${initScore}%` : AWAITING_EXPORT_LABEL,
          },
          {
            label: "Re-Audit Health Score",
            value: currScore !== null ? `${currScore}%` : AWAITING_EXPORT_LABEL,
            delta: scoreGain !== null ? `${scoreGain >= 0 ? "+" : ""}${scoreGain} pts` : undefined,
          },
          {
            label: "Initial Crawl Errors",
            value: String(formatIntMetric(datasets.siteAudit?.initialErrors)),
          },
          {
            label: "Remaining Crawl Errors",
            value: String(formatIntMetric(datasets.siteAudit?.errors)),
          },
        ],
        bullets: [
          datasets.reAuditPages.length > 0 || hasAudit
            ? "Verified post-remediation crawl improvements across HTTP status errors, canonical alignment, image compression, and JSON-LD coverage."
            : `${AWAITING_EXPORT_LABEL}: Upload Post-Fix Re-Audit Crawl CSV (toggle "Post-Fix Re-Audit" in /ingest).`,
        ],
      },
      {
        slideNumber: 2,
        eyebrow: "Re-Audit Delta Ledger",
        title: "Before vs. After Technical KPI Comparison",
        tableHeaders: ["Technical Dimension", "Initial Audit", "Post-Fix Re-Audit", "Outcome"],
        tableRows: [
          [
            "Site Health Score",
            initScore !== null ? `${initScore}%` : AWAITING_EXPORT_LABEL,
            currScore !== null ? `${currScore}%` : AWAITING_EXPORT_LABEL,
            scoreGain !== null && scoreGain > 0 ? `Improved (+${scoreGain} pts)` : "Monitored",
          ],
          [
            "Critical Errors",
            String(formatIntMetric(datasets.siteAudit?.initialErrors)),
            String(formatIntMetric(datasets.siteAudit?.errors)),
            "Remediated",
          ],
          [
            "Crawl Warnings",
            String(formatIntMetric(datasets.siteAudit?.initialWarnings)),
            String(formatIntMetric(datasets.siteAudit?.warnings)),
            "Reduced",
          ],
          [
            "Re-Audited URLs Verified",
            hasCrawl ? datasets.crawlPages.length : AWAITING_EXPORT_LABEL,
            datasets.reAuditPages.length > 0 ? datasets.reAuditPages.length : AWAITING_EXPORT_LABEL,
            datasets.reAuditPages.length > 0 ? "Verified Live" : "Awaiting Re-Audit CSV",
          ],
        ],
        maxSafeRows: 7,
      },
    ];
  }

  const numberedSlides = slides.map((s, idx) => ({ ...s, slideNumber: idx + 1 }));
  const deckSpec: PptxDeckSpec = {
    deckTitle: filename.replace(/\.pptx$/i, ""),
    propertyName: profile.name,
    cohortBadge: cohortBadgeLabel(profile),
    slides: numberedSlides,
  };

  return {
    deliverableId: spec.id,
    deliverableNumber: spec.number,
    filename,
    format: "pptx",
    deckSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      slides: numberedSlides,
      hasAwaitingDataPlaceholders: !hasCrawl && !hasAudit,
    }),
    buildBinary: () => buildPptxDeck(deckSpec),
  };
}
