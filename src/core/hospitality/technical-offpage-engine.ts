import {
  buildDocxDocument,
  buildXlsxWorkbook,
  type DocxDocumentSpec,
  type XlsxSheetSpec,
} from "./exporters";
import type { PreparedWorkbenchDeliverable } from "./onpage-local-engine";
import { formatPct1, runPreExportQA } from "./qa-gate";
import {
  AWAITING_EXPORT_LABEL,
  DELIVERABLE_CATALOG,
  resolveDeliverableFilename,
  type BacklinkProspectRow,
  type HospitalityDatasetBundle,
  type HospitalityPropertyProfile,
} from "./types";

// ── #13 Sitemap & Navigation Optimization (.xlsx) ───────────────────────────

export function prepareSitemapNavigationDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "sitemap-navigation")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const hasCrawl = datasets.crawlPages.length > 0;

  const rows: Array<Array<string | number | null>> = hasCrawl
    ? datasets.crawlPages.map((p) => {
        const flags: string[] = [];
        if (p.inSitemap && p.statusCode !== 200) {
          flags.push(`Non-200 in Sitemap (HTTP ${p.statusCode})`);
        }
        if (p.inSitemap && /noindex/i.test(p.metaRobots)) {
          flags.push("CRITICAL: Noindex URL inside sitemap.xml");
        }
        if (p.canonical && p.canonical !== p.url) {
          flags.push("Canonical Mismatch in Sitemap");
        }
        if (!p.inSitemap && p.statusCode === 200 && !/noindex/i.test(p.metaRobots)) {
          flags.push("Indexable 200 URL missing from sitemap.xml");
        }
        return [
          p.url,
          p.inSitemap ? "Yes" : "No",
          p.statusCode,
          p.metaRobots,
          p.canonical || "(Missing)",
          flags.length === 0 ? "CLEAN (200 Indexable)" : flags.join("; "),
          flags.length === 0
            ? "Keep in XML Sitemap"
            : p.statusCode !== 200 || /noindex/i.test(p.metaRobots)
            ? "Remove from sitemap.xml immediately"
            : "Align canonical or add indexable URL to sitemap.xml",
        ];
      })
    : [[AWAITING_EXPORT_LABEL, "—", 0, "—", "—", AWAITING_EXPORT_LABEL, "—"]];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Sitemap & Status Audit",
      headers: [
        "URL",
        "In sitemap.xml",
        "HTTP Status",
        "Meta Robots",
        "Declared Canonical",
        "Validation Verdict",
        "Action Required",
      ],
      rows,
    },
  ];

  return {
    deliverableNumber: 13,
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

// ── #14 Duplicate Content Audit (Jaccard / Cosine Similarity >= 80%) ────────

function tokenizeShingles(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (words.length < 2) return new Set(words);
  const shingles = new Set<string>();
  for (let i = 0; i < words.length - 1; i++) {
    shingles.add(`${words[i]}_${words[i + 1]}`);
  }
  return shingles;
}

export function computeJaccardSimilarityPct(textA: string, textB: string): number {
  const a = tokenizeShingles(textA);
  const b = tokenizeShingles(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  a.forEach((tok) => {
    if (b.has(tok)) intersection += 1;
  });
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 1000) / 10;
}

export function prepareDuplicateContentDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "duplicate-content")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const pages = datasets.crawlPages;
  const hasCrawl = pages.length > 0;

  const pairRows: Array<Array<string | number | null>> = [];
  for (let i = 0; i < pages.length; i++) {
    for (let j = i + 1; j < pages.length; j++) {
      const pA = pages[i]!;
      const pB = pages[j]!;
      const bodySim = computeJaccardSimilarityPct(
        `${pA.metaDescription} ${pA.bodySample}`,
        `${pB.metaDescription} ${pB.bodySample}`
      );
      const exactTitleMatch =
        pA.title.trim().length > 0 && pA.title.trim().toLowerCase() === pB.title.trim().toLowerCase();
      const exactMetaMatch =
        pA.metaDescription.trim().length > 0 &&
        pA.metaDescription.trim().toLowerCase() === pB.metaDescription.trim().toLowerCase();

      if (bodySim >= 80 || exactTitleMatch || exactMetaMatch) {
        const canonicalConflict = pA.canonical !== pB.url && pB.canonical !== pA.url;
        pairRows.push([
          pA.url,
          pB.url,
          formatPct1(bodySim).replace(/^\+/, ""),
          exactTitleMatch ? "Duplicate Title" : "Unique Title",
          exactMetaMatch ? "Duplicate Meta" : "Unique Meta",
          canonicalConflict ? "FLAGGED: Self-Canonical Conflict" : "Canonicalized",
          bodySim >= 80
            ? "Consolidate via 301 redirect, differentiate room/offer copy, or point rel=canonical to primary URL"
            : "Rewrite duplicate Title/Meta tag",
        ]);
      }
    }
  }

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Duplicate Similarity >=80%",
      headers: [
        "URL A",
        "URL B",
        "Jaccard Similarity %",
        "Title Uniqueness",
        "Meta Uniqueness",
        "Canonical Conflict Check",
        "Remediation Recommendation",
      ],
      rows: hasCrawl
        ? pairRows.length > 0
          ? pairRows
          : [["All Crawled Pages", "—", "0.0%", "Unique", "Unique", "Clean (<80% Similarity)", "No near-duplicates detected"]]
        : [[AWAITING_EXPORT_LABEL, "—", AWAITING_EXPORT_LABEL, "—", "—", "—", "—"]],
    },
  ];

  return {
    deliverableNumber: 14,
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

// ── #15 Live Hospitality JSON-LD Generator (SchemaCraft AI Bridge) ──────────

export function generateHospitalityJsonLdBundle(profile: HospitalityPropertyProfile): string {
  const baseUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Hotel", "LodgingBusiness"],
        "@id": `${baseUrl}/#hotel`,
        name: profile.name,
        url: `${baseUrl}/`,
        telephone: profile.nap.phone || undefined,
        address: {
          "@type": "PostalAddress",
          streetAddress: profile.nap.address || undefined,
          addressLocality: profile.locationCity || undefined,
        },
        checkinTime: "15:00",
        checkoutTime: "11:00",
        amenityFeature: profile.amenities.map((a) => ({
          "@type": "LocationFeatureSpecification",
          name: a,
          value: true,
        })),
      },
      {
        "@type": "Restaurant",
        "@id": `${baseUrl}/#restaurant`,
        name: profile.fbOutlets[0] || `${profile.name} Signature Dining`,
        url: `${baseUrl}/dining`,
        servesCuisine: "Contemporary Regional & Seafood",
        containedInPlace: { "@id": `${baseUrl}/#hotel` },
      },
      {
        "@type": "FAQPage",
        "@id": `${baseUrl}/#faq`,
        mainEntity: [
          {
            "@type": "Question",
            name: `What are check-in and check-out times at ${profile.name}?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: `Standard check-in at ${profile.name} begins at 3:00 PM and check-out is at 11:00 AM.`,
            },
          },
        ],
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${baseUrl}/#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
          { "@type": "ListItem", position: 2, name: "Rooms & Suites", item: `${baseUrl}/rooms-suites` },
        ],
      },
    ],
  };
  return JSON.stringify(graph, null, 2);
}

// ── #17 Internal Kickoff & Strategy List (.xlsx) ────────────────────────────

export function prepareStrategyListDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "internal-kickoff-strategy")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const baseUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;

  const strategyRows: Array<Array<string | number | null>> = [
    [
      "Destination CVB & Tourism Board",
      `Official ${profile.locationCity} Visitor & Convention Bureau Listing`,
      `${baseUrl}/`,
      profile.name,
      "High Priority — Foundational Authority",
    ],
    [
      "Culinary & Rooftop Press",
      profile.fbOutlets[0] || "On-Property Signature Dining & Seasonal Menu Feature",
      `${baseUrl}/dining`,
      `Dining at ${profile.name}`,
      "High Priority — Local & AI Citation Driver",
    ],
    [
      "Weddings & Group RFP Venues",
      "Regional Bridal Guides & Corporate Event Venue Directories",
      `${baseUrl}/meetings-weddings`,
      `${profile.locationCity} Wedding & Event Venue`,
      "High Revenue Impact",
    ],
    [
      "Comp-Set Replicable Domains (AS >= 6)",
      `${datasets.backlinks.filter((b) => b.authorityScore >= 6).length} Verified AS 6+ Prospects Identified`,
      `${baseUrl}/rooms-suites`,
      `Luxury Accommodations in ${profile.locationCity}`,
      datasets.backlinks.length > 0 ? "Active Prospect Pool" : AWAITING_EXPORT_LABEL,
    ],
  ];

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Master Off-Page Strategy",
      headers: [
        "Outreach Pillar",
        "Linkable Asset / Editorial Angle",
        "Target Property URL",
        "Target Anchor Theme",
        "Execution Priority",
      ],
      rows: strategyRows,
    },
  ];

  return {
    deliverableNumber: 17,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: datasets.backlinks.length === 0,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #18 Email Outreach Formatting (Mail-Merge .docx + .csv) ─────────────────

export function buildOutreachMailMergeCsv(profile: HospitalityPropertyProfile): string {
  const targetUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/`;
  const usp =
    profile.usps[0] ||
    `curated accommodations and ${profile.fbOutlets[0] ?? "signature hospitality"} in ${profile.locationCity}`;
  const lines = [
    "First_Name,Publication,Property_USP,Target_URL,Subject_Line",
    `"{{First_Name}}","{{Publication}}","${usp.replace(/"/g, '""')}","${targetUrl}","Editorial Feature Idea: ${profile.name} (${profile.locationCity})"`,
  ];
  return lines.join("\n");
}

export function prepareEmailOutreachDeliverable(
  profile: HospitalityPropertyProfile
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "email-outreach")!;
  const filename = resolveDeliverableFilename(spec, profile);

  const pitchTemplate = [
    "Hi {{First_Name}},",
    "",
    `I have been following {{Publication}}'s coverage of ${profile.locationCity} travel and dining, and wanted to share a timely story angle from ${profile.name}.`,
    "",
    "Why this resonates for {{Publication}} readers:",
    "• Differentiated Guest Experience: {{Property_USP}}",
    "• Official Resource & Press Visuals: {{Target_URL}}",
    "",
    `Would you be open to including ${profile.name} in an upcoming ${profile.locationCity} roundup or seasonal guide? Happy to share high-res photography or verified fact sheets.`,
    "",
    `Warm regards,\nHospitality Digital PR Team — ${profile.name}`,
  ].join("\n");

  const docSpec: DocxDocumentSpec = {
    title: `Email Outreach Mail-Merge Templates — ${profile.name}`,
    subtitle: "Task #18 Off-Page Outreach Deliverable · Merge Tags Verified",
    metadataLine: "Supported Merge Tokens: {{First_Name}}, {{Publication}}, {{Property_USP}}, {{Target_URL}}",
    sections: [
      {
        heading: "1. Travel & Lifestyle Media Mail-Merge Pitch",
        paragraphs: pitchTemplate.split("\n\n"),
      },
      {
        heading: "2. Local CVB, Partner & Venue Directory Pitch",
        paragraphs: [
          `Hello {{First_Name}}, we noticed {{Publication}} curates top hospitality resources in ${profile.locationCity}. Could we update/add ${profile.name} ({{Target_URL}}) highlighting {{Property_USP}}?`,
        ],
      },
    ],
  };

  return {
    deliverableNumber: 18,
    deliverableId: spec.id,
    filename,
    format: "docx",
    docSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      docTextBlocks: [pitchTemplate],
      hasAwaitingDataPlaceholders: false,
    }),
    buildBinary: async () => buildDocxDocument(docSpec),
  };
}

// ── #19 GBP Postings (Optional Toggle — <= 1,500 chars + CTA + UTM) ─────────

export function prepareGbpPostingsDeliverable(
  profile: HospitalityPropertyProfile
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "gbp-postings")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const baseUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;

  const themes = [
    {
      category: "Seasonal Stay",
      cta: "Book",
      path: "/rooms-suites",
      campaign: "gbp_seasonal_stay",
      copy: `Plan your upcoming getaway at ${profile.name} in ${profile.locationCity}. Reserve directly for our best available suite and guestroom rates, walkable neighborhood access, and personalized guest service.`,
    },
    {
      category: "Signature Dining",
      cta: "Reserve",
      path: "/dining",
      campaign: "gbp_dining_feature",
      copy: `Savor locally inspired menus and handcrafted cocktails at ${profile.fbOutlets[0] || `${profile.name} Dining`} in ${profile.locationCity}. Perfect for date nights, business dinners, and weekend gatherings.`,
    },
    {
      category: "Meetings & Weddings",
      cta: "Learn More",
      path: "/meetings-weddings",
      campaign: "gbp_events_rfp",
      copy: `Hosting a wedding, executive retreat, or private celebration in ${profile.locationCity}? Explore tailored event venues and dedicated group room blocks at ${profile.name}.`,
    },
    {
      category: "Direct Booking Offer",
      cta: "View Offer",
      path: "/offers",
      campaign: "gbp_direct_offer",
      copy: `Unlock direct-booking perks and seasonal packages when you reserve your stay on the official ${profile.name} website.`,
    },
  ];

  const rows: Array<Array<string | number | null>> = themes.map((t, idx) => {
    const safeCopy = t.copy.slice(0, 1480);
    const utmUrl = `${baseUrl}${t.path}?utm_source=google&utm_medium=organic&utm_campaign=${t.campaign}`;
    return [
      `Post #${idx + 1}`,
      t.category,
      safeCopy,
      safeCopy.length,
      safeCopy.length <= 1500 ? "PASS (<=1,500 chars)" : "OVER LIMIT",
      t.cta,
      utmUrl,
      "Awaiting Hotel Approval",
    ];
  });

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Monthly GBP Posts",
      headers: [
        "Slot",
        "Post Theme",
        "GBP Post Copy (<=1,500 Chars)",
        "Character Count",
        "Length Gate",
        "CTA Button",
        "UTM-Tagged Destination URL",
        "Approval Status",
      ],
      rows,
    },
  ];

  return {
    deliverableNumber: 19,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      hasAwaitingDataPlaceholders: false,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #20 PR Drafting & Distro Template (2027 Revised AP-Style .docx) ─────────

export function preparePrDistro2027Deliverable(
  profile: HospitalityPropertyProfile
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "pr-distro-2027")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const baseUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  const datelineCity = (profile.locationCity || "DESTINATION CITY").toUpperCase();

  const docSpec: DocxDocumentSpec = {
    title: `${profile.name} Unveils Elevated Guest Experience & Seasonal Programming in ${profile.locationCity}`,
    subtitle: `PR Distro — 2027 Revised AP-Style Hospitality Release Template · FOR IMMEDIATE RELEASE`,
    metadataLine: `Official Website: ${baseUrl} | Media Contact: Press Relations, ${profile.name} (${profile.nap.phone || "Media Desk"})`,
    sections: [
      {
        heading: "AP-Style Press Release Body (2027 Revised Template)",
        paragraphs: [
          `${datelineCity} — ${profile.name} today announced its curated seasonal hospitality programming, inviting leisure travelers, culinary enthusiasts, and group event planners to experience elevated stays in the heart of ${profile.locationCity}.`,
          `Designed to showcase the best of ${profile.locationCity}, ${profile.name} combines ${
            profile.roomTypes.slice(0, 2).join(" and ") || "thoughtfully appointed accommodations"
          } with ${
            profile.fbOutlets[0] || "locally inspired on-property dining"
          } and ${profile.amenities.slice(0, 2).join(", ") || "attentive guest amenities"}.`,
          `"Travelers visiting ${profile.locationCity} are seeking authentic local connection paired with seamless comfort," said the General Manager of ${profile.name}. "Our latest seasonal offerings and direct-booking privileges make ${profile.name} an effortless home base for weekend getaways, culinary evenings, and milestone celebrations."`,
          `Guests can explore seasonal offers, dining reservations, and event inquiries directly at ${baseUrl}.`,
        ],
      },
      {
        heading: `About ${profile.name} (Boilerplate)`,
        paragraphs: [
          `Located at ${profile.nap.address || profile.locationCity}, ${profile.name} delivers signature ${profile.propertyType.toLowerCase()} hospitality for business and leisure guests. For reservations and press inquiries, visit ${baseUrl} or call ${profile.nap.phone || "the property front desk"}.`,
          "###",
        ],
      },
    ],
  };

  return {
    deliverableNumber: 20,
    deliverableId: spec.id,
    filename,
    format: "docx",
    docSpec,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      docTextBlocks: docSpec.sections.flatMap((s) => s.paragraphs ?? []),
      hasAwaitingDataPlaceholders: false,
    }),
    buildBinary: async () => buildDocxDocument(docSpec),
  };
}

// ── #21 Competitors Backlink Analysis (STRICT Authority Score AS >= 6) ──────

export function filterCompetitorBacklinksAs6(
  backlinks: BacklinkProspectRow[]
): { qualified: BacklinkProspectRow[]; strippedCount: number } {
  const seen = new Set<string>();
  const qualified: BacklinkProspectRow[] = [];
  let strippedCount = 0;

  for (const row of backlinks) {
    if (row.authorityScore < 6) {
      strippedCount += 1;
      continue;
    }
    const key = row.domain.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    qualified.push(row);
  }

  qualified.sort((a, b) => b.authorityScore - a.authorityScore);
  return { qualified, strippedCount };
}

export function prepareCompetitorsBacklinkDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "competitors-backlink-analysis")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const { qualified, strippedCount } = filterCompetitorBacklinksAs6(datasets.backlinks);
  const hasBacklinks = qualified.length > 0;

  const sheets: XlsxSheetSpec[] = [
    {
      name: "AS 6+ Backlink Prospects",
      headers: [
        "Referring Domain",
        "Authority Score (AS >= 6)",
        "Prospect Tier",
        "Competitor Matches",
        "Backlinks Count",
        "Client Already Linked",
        "Category",
      ],
      rows: hasBacklinks
        ? qualified.map((b) => [
            b.domain,
            b.authorityScore,
            b.tier,
            b.competitorMatches.join(", "),
            b.backlinksCount,
            b.targetLinked ? "Yes" : "No (Gap Prospect)",
            b.category,
          ])
        : [[AWAITING_EXPORT_LABEL, 6, "—", "—", 0, "—", "Upload Referring Domains CSV in /ingest"]],
    },
    {
      name: "AS Filter Hygiene Log",
      headers: ["Filter Rule", "Qualified Domains (AS >= 6)", "Low-Quality Domains Stripped (AS < 6)"],
      rows: [["Strict Authority Score >= 6 Gate", qualified.length, strippedCount]],
    },
  ];

  return {
    deliverableNumber: 21,
    deliverableId: spec.id,
    filename,
    format: "xlsx",
    sheets,
    qa: runPreExportQA(spec.id, {
      filename,
      property: profile,
      sheets,
      backlinkAuthorityScores: qualified.map((b) => b.authorityScore),
      hasAwaitingDataPlaceholders: !hasBacklinks,
    }),
    buildBinary: async () => buildXlsxWorkbook(sheets),
  };
}

// ── #22 Backlinking Strategy & Execution Tracker (.xlsx) ────────────────────

export function prepareBacklinkExecutionDeliverable(
  profile: HospitalityPropertyProfile,
  datasets: HospitalityDatasetBundle
): PreparedWorkbenchDeliverable {
  const spec = DELIVERABLE_CATALOG.find((d) => d.id === "backlinking-execution")!;
  const filename = resolveDeliverableFilename(spec, profile);
  const { qualified } = filterCompetitorBacklinksAs6(datasets.backlinks);
  const hasData = qualified.length > 0;

  const counts = {
    Completed: qualified.filter((b) => b.status === "Completed").length,
    Awaiting: qualified.filter((b) => b.status === "Awaiting").length,
    Declined: qualified.filter((b) => b.status === "Declined").length,
    Paid: qualified.filter((b) => b.status === "Paid").length,
  };

  const sheets: XlsxSheetSpec[] = [
    {
      name: "Backlink Execution Tracker",
      headers: [
        "Target Domain",
        "Authority Score",
        "Prospect Tier",
        "Category",
        "Execution Status",
        "Target Property URL",
      ],
      rows: hasData
        ? qualified.map((b) => [
            b.domain,
            b.authorityScore,
            b.tier,
            b.category,
            b.status,
            b.targetUrl || `https://${profile.domain}/`,
          ])
        : [[AWAITING_EXPORT_LABEL, 6, "—", "—", "Awaiting", "—"]],
    },
    {
      name: "Execution KPI Summary",
      headers: ["Execution Status", "Domain Count"],
      rows: [
        ["Completed", counts.Completed],
        ["Awaiting", counts.Awaiting],
        ["Declined", counts.Declined],
        ["Paid", counts.Paid],
      ],
    },
  ];

  return {
    deliverableNumber: 22,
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
