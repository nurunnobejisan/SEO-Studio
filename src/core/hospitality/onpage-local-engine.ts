import {
  buildDocxDocument,
  buildXlsxWorkbook,
  type DocxDocumentSpec,
  type XlsxSheetSpec,
} from "./exporters";
import { runPreExportQA, type PreExportQaResult } from "./qa-gate";
import { isBrandedKeyword } from "./reports-engine";
import {
  AWAITING_EXPORT_LABEL,
  DELIVERABLE_CATALOG,
  resolveDeliverableFilename,
  type CrawlPageRow,
  type HospitalityDatasetBundle,
  type HospitalityPropertyProfile,
  type KeywordIntent,
} from "./types";

export interface PreparedWorkbenchDeliverable {
  deliverableNumber: number;
  deliverableId: string;
  filename: string;
  format: "xlsx" | "docx";
  sheets?: XlsxSheetSpec[];
  docSpec?: DocxDocumentSpec;
  gemPrompt?: string;
  qa: PreExportQaResult;
  buildBinary: () => Promise<Uint8Array>;
}

// ── Deterministic SERP Pixel Width Calculator (Arial/Roboto 18px/13px scale) ─

export function measureTitlePixelWidth(title: string): number {
  let px = 0;
  for (const ch of title) {
    if ("MW@#%&".includes(ch)) px += 13.5;
    else if ("ABCDEFGHJKLNOPQRSTUVXYZ0123456789".includes(ch)) px += 10.5;
    else if ("ijl|!.,;:'\" ".includes(ch)) px += 4.6;
    else px += 8.6;
  }
  return Math.round(px);
}

export function measureMetaPixelWidth(desc: string): number {
  let px = 0;
  for (const ch of desc) {
    if ("MW@#%&".includes(ch)) px += 10.2;
    else if ("ABCDEFGHJKLNOPQRSTUVXYZ0123456789".includes(ch)) px += 7.8;
    else if ("ijl|!.,;:'\" ".includes(ch)) px += 3.6;
    else px += 6.4;
  }
  return Math.round(px);
}

function fitToPixelBudget(text: string, maxPx: number, isTitle: boolean): string {
  const measure = isTitle ? measureTitlePixelWidth : measureMetaPixelWidth;
  if (measure(text) <= maxPx) return text;
  const words = text.split(/\s+/);
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (measure(next) > maxPx - 12) break;
    out = next;
  }
  return out || text.slice(0, isTitle ? 52 : 140);
}

// ── Deterministic Hospitality Keyword Intent & Topic Classifier ─────────────

export function classifyHospitalityIntent(
  keyword: string,
  profile: HospitalityPropertyProfile
): { intent: KeywordIntent; cluster: string } {
  const lower = keyword.toLowerCase();
  if (isBrandedKeyword(lower, profile)) {
    return { intent: "Navigational", cluster: "Brand Navigational" };
  }
  if (/\b(wedding|venue|meeting|conference|ballroom|event|banquet|retreat)\b/.test(lower)) {
    return { intent: "Local/Venue", cluster: "Weddings & Meetings" };
  }
  if (/\b(restaurant|dining|rooftop|bar|brunch|seafood|steakhouse|menu|cocktail)\b/.test(lower)) {
    return { intent: "Local/Venue", cluster: "Dining & Culinary" };
  }
  if (/\b(book|rates|deals|offer|package|discount|price|reservation|suite|room)\b/.test(lower)) {
    return { intent: "Transactional", cluster: "Rooms, Suites & Offers" };
  }
  if (/\b(how|what|when|guide|things to do|itinerary|parking|faq|distance)\b/.test(lower)) {
    return { intent: "Informational", cluster: "Destination & Guest FAQ" };
  }
  if (/\b(spa|pool|pet friendly|amenit|fitness|valet)\b/.test(lower)) {
    return { intent: "Commercial", cluster: "Amenities & Wellness" };
  }
  return { intent: "Commercial", cluster: "Destination Hotel Discovery" };
}

// ── #1 SEO/AI Discovery Session (.docx + Prep Work GEM Prompt) ──────────────

export function extractHospitalityEntitiesFromHtml(htmlOrText: string): {
  roomTypes: string[];
  fbOutlets: string[];
  amenities: string[];
} {
  const lower = htmlOrText.toLowerCase();
  const roomCandidates = [
    ["king suite", "King Harbor Suite"],
    ["presidential", "Presidential Suite"],
    ["penthouse", "Penthouse Collection"],
    ["double queen", "Deluxe Double Queen"],
    ["oceanfront", "Oceanfront Guestroom"],
    ["waterfront", "Waterfront Guestroom"],
    ["studio", "Executive Studio"],
  ] as const;
  const fbCandidates = [
    ["rooftop", "Rooftop Bar & Lounge"],
    ["seafood", "Signature Seafood Grille"],
    ["steak", "Chophouse & Lounge"],
    ["cafe", "Lobby Artisan Cafe"],
    ["brunch", "Weekend Brunch Terrace"],
    ["raw bar", "Waterfront Raw Bar"],
  ] as const;
  const amenityCandidates = [
    ["spa", "Full-Service Spa"],
    ["pool", "Heated Pool"],
    ["pet", "Pet-Friendly Program"],
    ["fitness", "24/7 Fitness Studio"],
    ["valet", "Valet Parking"],
    ["wedding", "Waterfront Wedding & Event Venues"],
    ["concierge", "Dedicated Guest Concierge"],
  ] as const;

  return {
    roomTypes: roomCandidates.filter(([token]) => lower.includes(token)).map(([, label]) => label),
    fbOutlets: fbCandidates.filter(([token]) => lower.includes(token)).map(([, label]) => label),
    amenities: amenityCandidates.filter(([token]) => lower.includes(token)).map(([, label]) => label),
  };
}

export function prepareDiscoverySessionDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "discovery-session")!;
  const filename = resolveDeliverableFilename(spec, profile);

  const combinedCorpus = datasets.crawlPages
    .map((p) => `${p.title} ${p.metaDescription} ${p.h1s.join(" ")} ${p.bodySample}`)
    .join(" ");
  const inferred = extractHospitalityEntitiesFromHtml(combinedCorpus);

  const rooms = profile.roomTypes.length > 0 ? profile.roomTypes : inferred.roomTypes;
  const fb = profile.fbOutlets.length > 0 ? profile.fbOutlets : inferred.fbOutlets;
  const amenities = profile.amenities.length > 0 ? profile.amenities : inferred.amenities;
  const hasExtracted = rooms.length > 0 || fb.length > 0 || amenities.length > 0;

  const gemPrompt = [
    "### PREP WORK GEMINI GEM — HOSPITALITY DISCOVERY & GEO BRIEF",
    `Property Name: ${profile.name} (${profile.nameCode})`,
    `Primary Domain: https://${profile.domain}`,
    `Property Classification: ${profile.propertyType} | Baseline Cohort: ${
      profile.baselineCohort === "current" ? "Post-Oct 1, 2026" : "Pre-Oct 1, 2026"
    }`,
    `Destination Market: ${profile.locationCity || AWAITING_EXPORT_LABEL}`,
    `Competitive Set Domains: ${profile.compSetDomains.join(", ") || AWAITING_EXPORT_LABEL}`,
    `Verified Room Categories: ${rooms.join(", ") || AWAITING_EXPORT_LABEL}`,
    `Verified F&B Outlets: ${fb.join(", ") || AWAITING_EXPORT_LABEL}`,
    `Verified Amenities & Venues: ${amenities.join(", ") || AWAITING_EXPORT_LABEL}`,
    "",
    "INSTRUCTIONS FOR PREP WORK GEM:",
    "1. Use ONLY the verified property facts above — do not invent amenities, star ratings, or distances.",
    "2. Draft 5 non-branded SEO topic clusters (Rooms, Dining, Weddings/Meetings, Local Attractions, Seasonal Offers).",
    "3. Draft 10 conversational AI discovery prompts travelers ask ChatGPT, Perplexity, and Gemini in this market.",
  ].join("\n");

  const docSpec: DocxDocumentSpec = {
    title: `SEO & AI Discovery Session — ${profile.name}`,
    subtitle: `Task #1 Kickoff Deliverable · ${profile.propertyType} Routing · ${profile.locationCity}`,
    metadataLine: `Domain: https://${profile.domain} | Comp Set: ${profile.compSetDomains.join(", ") || AWAITING_EXPORT_LABEL}`,
    sections: [
      {
        heading: "1. Property Identity & Routing Profile",
        table: {
          headers: ["Dimension", "Verified Value"],
          rows: [
            ["Property Name", profile.name],
            ["Hotel Namecode", profile.nameCode],
            ["Property Type", profile.propertyType],
            [
              "Baseline Cohort",
              profile.baselineCohort === "current"
                ? "Current Cohort (Post-Oct 1, 2026)"
                : "Pre-Oct 1, 2026 Legacy Cohort",
            ],
            ["Canonical NAP Address", profile.nap.address || AWAITING_EXPORT_LABEL],
            ["Canonical NAP Phone", profile.nap.phone || AWAITING_EXPORT_LABEL],
          ],
        },
      },
      {
        heading: "2. Extracted Hospitality Entities (Rooms, F&B, Amenities)",
        bullets: [
          `Accommodations & Suites: ${rooms.length > 0 ? rooms.join(", ") : AWAITING_EXPORT_LABEL}`,
          `Dining & Culinary Outlets: ${fb.length > 0 ? fb.join(", ") : AWAITING_EXPORT_LABEL}`,
          `Signature Amenities & Event Spaces: ${amenities.length > 0 ? amenities.join(", ") : AWAITING_EXPORT_LABEL}`,
          `Competitive Set Benchmarks: ${profile.compSetDomains.join(", ") || AWAITING_EXPORT_LABEL}`,
        ],
      },
      {
        heading: "3. Copy-Ready Prep Work Gemini Gem Prompt Bundle",
        paragraphs: [gemPrompt],
      },
    ],
  };

  const docTextBlocks = docSpec.sections.flatMap((s) => [
    ...(s.paragraphs ?? []),
    ...(s.bullets ?? []),
  ]);

  return {
    deliverableNumber: 1,
    deliverableId: spec.id,
    filename,
    format: "docx",
    docSpec,
    gemPrompt,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      docTextBlocks,
      hasAwaitingDataPlaceholders: !hasExtracted,
    }),
    buildBinary: async () => buildDocxDocument(docSpec),
  };
}

// ── #3 Keyword Research (.xlsx) ─────────────────────────────────────────────

export function prepareKeywordResearchDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "keyword-research")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasKws = datasets.keywords.length > 0;

  const classified = datasets.keywords.map((k) => {
    const { intent, cluster } = classifyHospitalityIntent(k.keyword, profile);
    return { ...k, intent, cluster };
  });

  const clusterCounts = new Map<string, { count: number; totalVol: number }>();
  for (const row of classified) {
    const prev = clusterCounts.get(row.cluster) ?? { count: 0, totalVol: 0 };
    clusterCounts.set(row.cluster, {
      count: prev.count + 1,
      totalVol: prev.totalVol + (row.volume ?? 0),
    });
  }

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Keyword Strategy Pool",
      headers: [
        "Keyword",
        "Search Volume",
        "Intent Classification",
        "Topic Cluster",
        "Branded Segment",
        "Current Rank",
        "KD %",
        "Target URL",
      ],
      rows: hasKws
        ? classified.map((k) => [
            k.keyword,
            k.volume ?? 0,
            k.intent,
            k.cluster,
            isBrandedKeyword(k.keyword, profile) ? "Branded" : "Non-Branded",
            k.currentRank ?? "Not Ranked",
            k.kd !== null ? Math.round(k.kd) : "—",
            k.url || "/",
          ])
        : [[AWAITING_EXPORT_LABEL, 0, "—", "—", "—", "—", "—", "—"]],
    },
    {
      name: "Topic Clusters Summary",
      headers: ["Topic Cluster", "Keyword Count", "Combined Monthly Search Volume"],
      rows:
        clusterCounts.size > 0
          ? Array.from(clusterCounts.entries()).map(([cluster, st]) => [
              cluster,
              st.count,
              Math.round(st.totalVol),
            ])
          : [[AWAITING_EXPORT_LABEL, 0, 0]],
    },
  ];

  return {
    deliverableNumber: 3,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasKws,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #4 Compsets Keywords Analysis (.xlsx) ───────────────────────────────────

export function prepareCompsetsGapDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "compsets-keywords-analysis")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const comps = profile.compSetDomains.slice(0, 3);
  const hasData = datasets.compsetKeywords.length > 0;

  const rows: Array<Array<string | number | null>> = hasData
    ? datasets.compsetKeywords.map((row) => {
        const compRanks = Object.values(row.competitorRanks).filter(
          (v): v is number => v !== null && v > 0
        );
        const bestComp = compRanks.length > 0 ? Math.min(...compRanks) : null;
        let gapType = "Competitive Parity";
        if ((row.targetRank === null || row.targetRank === 0) && bestComp !== null && bestComp <= 20) {
          gapType = "Missing (Comp Top 20)";
        } else if (
          row.targetRank !== null &&
          bestComp !== null &&
          row.targetRank > bestComp &&
          row.targetRank > 10
        ) {
          gapType = "Weak (Behind Comp Set)";
        } else if (row.targetRank !== null && (bestComp === null || row.targetRank <= bestComp)) {
          gapType = "Leader";
        }
        return [
          row.keyword,
          row.volume !== null ? Math.round(row.volume) : 0,
          gapType,
          row.targetRank ?? "0 (Unranked)",
          bestComp ?? "—",
          ...comps.map((c) => row.competitorRanks[c] ?? "—"),
        ];
      })
    : [[AWAITING_EXPORT_LABEL, 0, AWAITING_EXPORT_LABEL, "—", "—", ...comps.map(() => "—")]];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Comp Set Gap Matrix",
      headers: [
        "Keyword",
        "Search Volume",
        "Opportunity Gap Type",
        `${profile.name} Rank`,
        "Best Comp Rank",
        ...comps,
      ],
      rows,
    },
  ];

  return {
    deliverableNumber: 4,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasData,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #6 Title & Meta Description (<= 580px & <= 920px Validator + Drafts) ────

export function prepareTitleMetaDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "title-meta")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;

  const rows: Array<Array<string | number | null>> = hasCrawl
    ? datasets.crawlPages.map((page) => {
        const currTitlePx = measureTitlePixelWidth(page.title);
        const currMetaPx = measureMetaPixelWidth(page.metaDescription);
        const titleOk = page.title.length > 0 && currTitlePx <= 580;
        const metaOk = page.metaDescription.length >= 70 && currMetaPx <= 920;

        const slugTopic =
          page.url
            .replace(/^https?:\/\/[^/]+/, "")
            .replace(/[-_/]+/g, " ")
            .trim()
            .replace(/\b\w/g, (c) => c.toUpperCase()) || `Luxury Hotel in ${profile.locationCity}`;

        const rawDraftTitle = `${slugTopic} | ${profile.name}`;
        const draftTitle = fitToPixelBudget(rawDraftTitle, 580, true);

        const rawDraftMeta = `Discover ${slugTopic.toLowerCase()} at ${profile.name} in ${profile.locationCity}. Book direct for best rates, curated amenities, and signature hospitality.`;
        const draftMeta = fitToPixelBudget(rawDraftMeta, 920, false);

        return [
          page.url,
          page.title || "(Missing)",
          page.title.length,
          currTitlePx,
          titleOk ? "PASS (<=580px)" : "FLAGGED (>580px or Empty)",
          draftTitle,
          measureTitlePixelWidth(draftTitle),
          page.metaDescription || "(Missing)",
          currMetaPx,
          metaOk ? "PASS (<=920px)" : "FLAGGED",
          draftMeta,
          measureMetaPixelWidth(draftMeta),
        ];
      })
    : [[AWAITING_EXPORT_LABEL, "—", 0, 0, "Awaiting Crawl", "—", 0, "—", 0, "—", "—", 0]];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Title & Meta Pixel Audit",
      headers: [
        "URL",
        "Current Title",
        "Title Chars",
        "Title Pixels (<=580px)",
        "Title Gate",
        "Recommended Title",
        "Draft Title Px",
        "Current Meta Description",
        "Meta Pixels (<=920px)",
        "Meta Gate",
        "Recommended Meta Description",
        "Draft Meta Px",
      ],
      rows,
    },
  ];

  return {
    deliverableNumber: 6,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasCrawl,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #7 USP & Headline Optimization (.docx) ──────────────────────────────────

export function prepareUspHeadlineDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "usp-headline-optimization")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;

  const pageRows = hasCrawl
    ? datasets.crawlPages.slice(0, 12).map((p) => {
        const currentH1 = p.h1s[0] || "(Missing H1)";
        const slugLabel =
          p.url.replace(/^https?:\/\/[^/]+/, "").replace(/[-_/]+/g, " ").trim() || "Homepage Hero";
        const recommendedHeadline = `${profile.name}: Signature ${
          slugLabel === "Homepage Hero" ? `${profile.locationCity} Hospitality` : slugLabel
        }`;
        return [p.url, currentH1, recommendedHeadline];
      })
    : [[AWAITING_EXPORT_LABEL, AWAITING_EXPORT_LABEL, AWAITING_EXPORT_LABEL]];

  const docSpec: DocxDocumentSpec = {
    title: `USP & Headline Optimization — ${profile.name}`,
    subtitle: `Task #7 On-Page Copy Deliverable · ${profile.propertyType} Positioning`,
    metadataLine: `Domain: https://${profile.domain} | Comp Set Benchmarks: ${profile.compSetDomains.join(", ") || AWAITING_EXPORT_LABEL}`,
    sections: [
      {
        heading: "1. Core Property USPs vs. Competitive Set",
        bullets: [
          `Direct Booking Value Proposition: Official direct rates and guest privileges at ${profile.name} (${profile.locationCity}).`,
          `Competitive Differentiation against ${profile.compSetDomains.slice(0, 3).join(", ") || "local comp set"}: Emphasize verified location, room configurations, and on-site dining.`,
          ...(profile.usps.length > 0
            ? profile.usps
            : ["Align hero H1 copy with primary non-branded discovery intent while preserving brand voice."]),
        ],
      },
      {
        heading: "2. Page-by-Page H1 & Hero Headline Recommendations",
        table: {
          headers: ["Target URL", "Current H1 / Hero Headline", "Recommended Hospitality Headline"],
          rows: pageRows,
        },
      },
    ],
  };

  return {
    deliverableNumber: 7,
    deliverableId: spec.id,
    filename,
    format: "docx",
    docSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      docTextBlocks: docSpec.sections.flatMap((s) => s.bullets ?? []),
      hasAwaitingDataPlaceholders: !hasCrawl,
    }),
    buildBinary: async () => buildDocxDocument(docSpec),
  };
}

// ── #8 Heading Structure Optimization (.xlsx) ───────────────────────────────

export function auditPageHeadingHierarchy(page: CrawlPageRow): {
  h1Count: number;
  skippedLevels: boolean;
  issues: string[];
} {
  const h1Count = page.h1s.length;
  const issues: string[] = [];
  if (h1Count === 0) issues.push("Missing H1");
  if (h1Count > 1) issues.push(`Multiple H1s (${h1Count})`);

  let skippedLevels = false;
  const sorted = page.headings;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!.level;
    const curr = sorted[i]!.level;
    if (curr > prev + 1) {
      skippedLevels = true;
      issues.push(`Skipped Level (H${prev} -> H${curr})`);
      break;
    }
  }
  return { h1Count, skippedLevels, issues };
}

export function prepareHeadingStructureDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "heading-structure")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;

  const rows: Array<Array<string | number | null>> = hasCrawl
    ? datasets.crawlPages.map((p) => {
        const audit = auditPageHeadingHierarchy(p);
        const outline = p.headings.map((h) => `H${h.level}: ${h.text}`).join(" | ") || "(No Headings)";
        return [
          p.url,
          audit.h1Count,
          outline,
          audit.issues.length === 0 ? "Valid Hierarchy" : audit.issues.join(", "),
          audit.issues.length === 0
            ? "Maintain current H1-H3 keyword structure"
            : `Consolidate to single keyword-focused H1 and sequential H2->H3 subheadings`,
        ];
      })
    : [[AWAITING_EXPORT_LABEL, 0, "—", AWAITING_EXPORT_LABEL, "—"]];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "H1-H6 Hierarchy Audit",
      headers: ["URL", "H1 Count", "Extracted H1-H6 Tree", "Detected Issues", "Recommended Fix"],
      rows,
    },
  ];

  return {
    deliverableNumber: 8,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasCrawl,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #9 Menu Audits (Optional Toggle — Menu Audit - [HOTEL NAMECODE].xlsx) ───

export function prepareMenuAuditDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "menu-audit")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;

  const allUrlsAndAnchors = datasets.crawlPages
    .flatMap((p) => [p.url, ...p.internalOutlinks.map((l) => `${l.target} ${l.anchor}`)])
    .join(" ")
    .toLowerCase();

  const requiredRevenueHubs = [
    { hub: "Rooms & Suites", regex: /room|suite|accommodation/, impact: "Core Booking Engine Funnel" },
    { hub: "Dining & Culinary", regex: /dining|restaurant|bar|menu/, impact: "Local F&B & Ancillary Spend" },
    { hub: "Meetings & Weddings", regex: /wedding|meeting|event|venue/, impact: "High-Ticket Group RFP Capture" },
    { hub: "Special Offers & Packages", regex: /offer|package|deal|promo/, impact: "Direct Conversion Lift vs. OTAs" },
    { hub: "Photo Gallery & Virtual Tour", regex: /gallery|photo|tour/, impact: "Visual Engagement & Dwell Time" },
  ];

  const rows: Array<Array<string | number | null>> = requiredRevenueHubs.map((item) => {
    const present = hasCrawl ? item.regex.test(allUrlsAndAnchors) : null;
    return [
      item.hub,
      present === null ? AWAITING_EXPORT_LABEL : present ? "Present in Navigation" : "MISSING REVENUE PAGE",
      present === false ? "High Priority — Add Top-Level Nav Link" : "Verify <= 2 Clicks & Descriptive Anchor",
      item.impact,
    ];
  });

  const sheets: XlsxSheetSpec[] = [
    {
      name: `Menu Audit ${profile.nameCode}`,
      headers: ["Revenue Navigation Hub", "Navigation Status", "UX & Anchor Recommendation", "Revenue Impact"],
      rows,
    },
  ];

  return {
    deliverableNumber: 9,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasCrawl,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #10 Interpage Linking (Marriott Brand vs. New Soft/Vanity Templates) ────

export function prepareInterpageLinkingDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "interpage-linking")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;
  const isMarriott = profile.interpageTemplateFormat === "marriott";

  const headers = isMarriott
    ? [
        "Marriott Brand Hub",
        "Source Page URL",
        "Recommended Target URL",
        "Recommended Anchor Text",
        "Target Click Depth",
        "Orphan / Depth Flag",
      ]
    : [
        "Soft / Vanity Experiential Pillar",
        "Origin URL",
        "Contextual Copy Placement",
        "Natural Vanity Anchor",
        "Target Landing URL",
        "Inlinks / Orphan Status",
      ];

  const homeUrl = datasets.crawlPages[0]?.url ?? `https://${profile.domain}/`;

  const rows: Array<Array<string | number | null>> = hasCrawl
    ? datasets.crawlPages.map((p) => {
        const isOrphan = p.clickDepth > 0 && p.internalInlinks === 0;
        const deepClick = p.clickDepth > 3;
        const flag = isOrphan
          ? "ORPHAN PAGE (0 Inlinks)"
          : deepClick
          ? `DEEP CLICK DEPTH (${p.clickDepth} > 3)`
          : "Healthy Link Equity";
        const anchor =
          p.h1s[0] ||
          p.title.split("|")[0]?.trim() ||
          `${profile.name} ${profile.locationCity}`;

        if (isMarriott) {
          return [
            profile.brandChain || "Marriott Brand Standard",
            homeUrl,
            p.url,
            anchor,
            p.clickDepth,
            flag,
          ];
        }
        return [
          "Boutique & Experiential Discovery",
          homeUrl,
          "Body Editorial Paragraph 2",
          anchor,
          p.url,
          `${p.internalInlinks} inlinks (${flag})`,
        ];
      })
    : [headers.map((_, i) => (i === 0 ? AWAITING_EXPORT_LABEL : "—"))];

  const sheets: XlsxSheetSpec[] = [
    {
      name: isMarriott ? "Marriott Interpage Linking" : "Soft Vanity Interpage Links",
      headers,
      rows,
    },
  ];

  return {
    deliverableNumber: 10,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasCrawl,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #11 Image Optimization (>150KB Flag & ADA Hospitality Alt Text) ─────────

export function isGenericOrMissingAlt(alt: string): boolean {
  const clean = alt.trim();
  if (!clean) return true;
  return /^(img[_-]?\d+|dsc[_-]?\d+|image|photo|banner|hero|untitled|picture|\d+)$/i.test(clean);
}

export function draftAdaHospitalityAltText(
  imgSrc: string,
  pageTitle: string,
  profile: HospitalityPropertyProfile
): string {
  const fileToken = imgSrc
    .split("/")
    .pop()
    ?.replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b(img|dsc|\d{3,})\b/gi, "")
    .trim();
  const context = fileToken || pageTitle.split("|")[0]?.trim() || "guest accommodation";
  const draft = `${context.replace(/\b\w/g, (c) => c.toUpperCase())} at ${profile.name} in ${profile.locationCity}`;
  return draft.slice(0, 120);
}

export function prepareImageOptimizationDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "image-optimization")!;
  const filename = resolveDeliverableFilename(spec, profile);

  const imageRows: Array<Array<string | number | null>> = [];
  for (const page of datasets.crawlPages) {
    for (const img of page.images) {
      const over150 = (img.sizeKb ?? 0) > 150;
      const badAlt = isGenericOrMissingAlt(img.alt);
      const adaDraft = badAlt
        ? draftAdaHospitalityAltText(img.src, page.title, profile)
        : img.alt;
      imageRows.push([
        page.url,
        img.src,
        img.sizeKb !== null ? Math.round(img.sizeKb) : AWAITING_EXPORT_LABEL,
        over150 ? "FLAGGED (>150KB — Compress to WebP/AVIF)" : "OK (<=150KB)",
        img.alt || "(Missing Alt)",
        badAlt ? "FLAGGED (Missing / Generic)" : "ADA Compliant",
        adaDraft,
      ]);
    }
  }

  const hasImages = imageRows.length > 0;
  const sheets: XlsxSheetSpec[] = [
    {
      name: "Image & ADA Alt Audit",
      headers: [
        "Page URL",
        "Image Source URL",
        "File Size (KB)",
        "Compression Gate (>150KB)",
        "Current Alt Attribute",
        "Alt Quality Status",
        "Recommended ADA Hospitality Alt Text",
      ],
      rows: hasImages
        ? imageRows
        : [[AWAITING_EXPORT_LABEL, "—", AWAITING_EXPORT_LABEL, "—", "—", "—", "—"]],
    },
  ];

  return {
    deliverableNumber: 11,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasImages,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #23 Google Map Citation & NAP Consistency Auditor (.xlsx) ───────────────

export function prepareCitationNapDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "google-map-citation")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCitations = datasets.citations.length > 0;

  const rows: Array<Array<string | number | null>> = hasCitations
    ? datasets.citations.map((c) => {
        const mismatches: string[] = [];
        if (c.listedName.trim() !== profile.nap.name.trim()) mismatches.push("Name Mismatch");
        if (c.listedAddress.trim() !== profile.nap.address.trim()) mismatches.push("Address Mismatch");
        if (c.listedPhone.trim() !== profile.nap.phone.trim()) mismatches.push("Phone Mismatch");
        if (c.listedWebsite.trim().replace(/\/+$/, "") !== profile.nap.website.trim().replace(/\/+$/, "")) {
          mismatches.push("Website / Protocol Mismatch");
        }
        return [
          c.directory,
          c.listedName || "(Missing)",
          c.listedAddress || "(Missing)",
          c.listedPhone || "(Missing)",
          c.listedWebsite || "(Missing)",
          mismatches.length === 0 ? "EXACT NAP MATCH" : `FLAGGED: ${mismatches.join(", ")}`,
          mismatches.length === 0
            ? "Verified — No Action Required"
            : `Update listing to match canonical NAP: ${profile.nap.name} | ${profile.nap.address} | ${profile.nap.phone}`,
        ];
      })
    : [[AWAITING_EXPORT_LABEL, "—", "—", "—", "—", AWAITING_EXPORT_LABEL, "—"]];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "NAP Citation Consistency",
      headers: [
        "Directory / Platform",
        "Listed Business Name",
        "Listed Street Address",
        "Listed Phone",
        "Listed Website",
        "NAP Exact-String Verdict",
        "Remediation Action",
      ],
      rows,
    },
  ];

  return {
    deliverableNumber: 23,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: !hasCitations,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}
