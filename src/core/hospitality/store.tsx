"use client";

import * as React from "react";
import Dexie, { type Table } from "dexie";
import { ingestUniversalFile } from "./ingest-parser";
import type {
  BacklinkExecutionStatus,
  DeliverableExportRecord,
  HospitalityDatasetBundle,
  HospitalityPropertyProfile,
  IngestFileLog,
} from "./types";

interface StoredPropertyState {
  propertyId: string;
  profile: HospitalityPropertyProfile;
  datasets: HospitalityDatasetBundle;
  exports: Record<number, DeliverableExportRecord>;
}

class HospitalityLocalDb extends Dexie {
  workspaces!: Table<StoredPropertyState, string>;

  constructor() {
    super("seo_studio_hospitality_v5_db");
    this.version(1).stores({
      workspaces: "propertyId",
    });
  }
}

let dbInstance: HospitalityLocalDb | null = null;
function getDb(): HospitalityLocalDb | null {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return null;
  if (!dbInstance) {
    dbInstance = new HospitalityLocalDb();
  }
  return dbInstance;
}

export function createEmptyDatasetBundle(): HospitalityDatasetBundle {
  return {
    keywords: [],
    compsetKeywords: [],
    aiPrompts: [],
    siteAudit: null,
    crawlPages: [],
    reAuditPages: [],
    backlinks: [],
    citations: [],
    analytics: null,
    ingestLogs: [],
  };
}

export function createDefaultPropertyProfile(
  overrides?: Partial<HospitalityPropertyProfile>
): HospitalityPropertyProfile {
  const name = overrides?.name ?? "The Grand Harbor Hotel";
  const slug =
    overrides?.slug ??
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return {
    id: overrides?.id ?? "prop-default-hospitality",
    name,
    slug: slug || "property",
    nameCode: overrides?.nameCode ?? "BOSGH",
    domain: overrides?.domain ?? "grandharborhotel.example.com",
    propertyType: overrides?.propertyType ?? "Branded",
    baselineCohort: overrides?.baselineCohort ?? "current",
    brandChain: overrides?.brandChain ?? "Marriott",
    brandRegexPattern: overrides?.brandRegexPattern ?? "marriott|bonvoy|grand\\s*harbor",
    locationCity: overrides?.locationCity ?? "Boston, MA",
    compSetDomains: overrides?.compSetDomains ?? [
      "harborviewboston.example.com",
      "seaportluxuryhotel.example.com",
      "beaconhillinn.example.com",
    ],
    nap: overrides?.nap ?? {
      name: "The Grand Harbor Hotel",
      address: "210 Atlantic Ave, Boston, MA 02110",
      phone: "(617) 555-0194",
      website: "https://grandharborhotel.example.com",
    },
    roomTypes: overrides?.roomTypes ?? [],
    fbOutlets: overrides?.fbOutlets ?? [],
    amenities: overrides?.amenities ?? [],
    usps: overrides?.usps ?? [],
    optionalMenuAuditEnabled: overrides?.optionalMenuAuditEnabled ?? true,
    optionalGbpEnabled: overrides?.optionalGbpEnabled ?? true,
    interpageTemplateFormat: overrides?.interpageTemplateFormat ?? "marriott",
    updatedAt: new Date().toISOString(),
  };
}

export function buildLabeledQaSampleFixture(
  profile: HospitalityPropertyProfile
): HospitalityDatasetBundle {
  const now = new Date().toISOString();
  const baseUrl = `https://${profile.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return {
    keywords: [
      {
        keyword: "luxury waterfront hotel boston",
        volume: 1900,
        currentRank: 4,
        previousRank: 9,
        baselineRank: 16,
        yoyRank: 18,
        url: `${baseUrl}/`,
        traffic: 310,
        previousTraffic: 145,
        cpc: 4.8,
        kd: 46,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: "boston harbor hotel suites",
        volume: 880,
        currentRank: 3,
        previousRank: 6,
        baselineRank: 12,
        yoyRank: 14,
        url: `${baseUrl}/rooms-suites`,
        traffic: 195,
        previousTraffic: 110,
        cpc: 5.2,
        kd: 41,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: "rooftop seafood restaurant boston waterfront",
        volume: 720,
        currentRank: 5,
        previousRank: 11,
        baselineRank: 21,
        yoyRank: 24,
        url: `${baseUrl}/dining`,
        traffic: 128,
        previousTraffic: 52,
        cpc: 3.1,
        kd: 35,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: "wedding venue boston harbor",
        volume: 590,
        currentRank: 7,
        previousRank: 13,
        baselineRank: 25,
        yoyRank: 28,
        url: `${baseUrl}/meetings-weddings`,
        traffic: 74,
        previousTraffic: 29,
        cpc: 6.4,
        kd: 39,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: "pet friendly hotel downtown boston",
        volume: 480,
        currentRank: 8,
        previousRank: 10,
        baselineRank: 19,
        yoyRank: 20,
        url: `${baseUrl}/amenities`,
        traffic: 54,
        previousTraffic: 38,
        cpc: 3.9,
        kd: 37,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: "micro niche low vol query boston",
        volume: 20,
        currentRank: 6,
        previousRank: 8,
        baselineRank: 10,
        yoyRank: 12,
        url: `${baseUrl}/faq`,
        traffic: 4,
        previousTraffic: 3,
        cpc: 1.5,
        kd: 18,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
      {
        keyword: `${profile.name.toLowerCase()} reservations`,
        volume: 2400,
        currentRank: 1,
        previousRank: 1,
        baselineRank: 1,
        yoyRank: 1,
        url: `${baseUrl}/`,
        traffic: 1120,
        previousTraffic: 1060,
        cpc: 2.2,
        kd: 15,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-SEMrush-Positions.csv",
      },
    ],
    compsetKeywords: [
      {
        keyword: "luxury waterfront hotel boston",
        volume: 1900,
        targetRank: 4,
        previousTargetRank: 9,
        competitorRanks: {
          [profile.compSetDomains[0] ?? "comp1.com"]: 2,
          [profile.compSetDomains[1] ?? "comp2.com"]: 6,
          [profile.compSetDomains[2] ?? "comp3.com"]: 11,
        },
        sourceFile: "QA-Fixture-CompSet-Positions.csv",
      },
      {
        keyword: "corporate retreat hotel boston seaport",
        volume: 390,
        targetRank: null,
        previousTargetRank: null,
        competitorRanks: {
          [profile.compSetDomains[0] ?? "comp1.com"]: 3,
          [profile.compSetDomains[1] ?? "comp2.com"]: 5,
          [profile.compSetDomains[2] ?? "comp3.com"]: 14,
        },
        sourceFile: "QA-Fixture-CompSet-Positions.csv",
      },
      {
        keyword: "boutique spa hotel boston harbor",
        volume: 540,
        targetRank: 24,
        previousTargetRank: 29,
        competitorRanks: {
          [profile.compSetDomains[0] ?? "comp1.com"]: 4,
          [profile.compSetDomains[1] ?? "comp2.com"]: 7,
          [profile.compSetDomains[2] ?? "comp3.com"]: 9,
        },
        sourceFile: "QA-Fixture-CompSet-Positions.csv",
      },
    ],
    aiPrompts: [
      {
        prompt: "best luxury waterfront hotels in Boston with harbor view suites",
        engine: "ChatGPT",
        brandMentioned: true,
        cited: true,
        citationUrl: `${baseUrl}/rooms-suites`,
        competitorMentions: ["Harbor View Boston"],
        previousBrandMentioned: false,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-Visibility-Suite.csv",
      },
      {
        prompt: "top wedding venues on Boston Harbor with hotel room blocks",
        engine: "Perplexity",
        brandMentioned: true,
        cited: true,
        citationUrl: `${baseUrl}/meetings-weddings`,
        competitorMentions: ["Seaport Luxury Hotel"],
        previousBrandMentioned: true,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-Visibility-Suite.csv",
      },
      {
        prompt: "pet friendly waterfront hotels near downtown Boston",
        engine: "Gemini",
        brandMentioned: true,
        cited: false,
        citationUrl: "",
        competitorMentions: ["Beacon Hill Inn"],
        previousBrandMentioned: false,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-Visibility-Suite.csv",
      },
      {
        prompt: "best hotel rooftop seafood dining in Boston",
        engine: "AI Overviews",
        brandMentioned: false,
        cited: false,
        citationUrl: "",
        competitorMentions: ["Harbor View Boston", "Seaport Luxury Hotel"],
        previousBrandMentioned: false,
        monthLabel: "Current",
        sourceFile: "QA-Fixture-Visibility-Suite.csv",
      },
    ],
    siteAudit: {
      healthScore: 91,
      initialHealthScore: 74,
      errors: 2,
      initialErrors: 19,
      warnings: 11,
      initialWarnings: 38,
      notices: 24,
      crawledPages: 48,
      lcpMs: 1950,
      cls: 0.04,
      inpMs: 140,
      sourceFile: "QA-Fixture-Site-Audit.pdf",
    },
    crawlPages: [
      {
        url: `${baseUrl}/`,
        statusCode: 200,
        title: `${profile.name} | Luxury Waterfront Hotel in Boston Harbor`,
        metaDescription: `Experience harborfront suites, rooftop seafood dining, and signature waterfront weddings at ${profile.name} in downtown Boston.`,
        h1s: [`Welcome to ${profile.name}`],
        headings: [
          { level: 1, text: `Welcome to ${profile.name}` },
          { level: 2, text: "Harborview Rooms & Suites" },
          { level: 2, text: "Waterfront Dining & Rooftop Raw Bar" },
        ],
        wordCount: 820,
        canonical: `${baseUrl}/`,
        metaRobots: "index, follow",
        inSitemap: true,
        clickDepth: 0,
        internalInlinks: 18,
        internalOutlinks: [
          { target: `${baseUrl}/rooms-suites`, anchor: "Harborview Suites", isNav: true },
          { target: `${baseUrl}/dining`, anchor: "Rooftop Dining", isNav: true },
          { target: `${baseUrl}/amenities`, anchor: "Amenities", isNav: true },
        ],
        images: [
          { src: `${baseUrl}/hero-harbor.jpg`, alt: "Panoramic Boston Harbor view from hotel terrace", sizeKb: 245, width: 1920, height: 1080 },
          { src: `${baseUrl}/lobby.jpg`, alt: "", sizeKb: 180, width: 1200, height: 800 },
        ],
        jsonLdTypes: ["Hotel", "BreadcrumbList"],
        jsonLdRaw: [],
        bodySample: `Discover luxury waterfront accommodations at ${profile.name} featuring panoramic harbor views, rooftop seafood dining, and walkable downtown Boston access.`,
        sourceFile: "QA-Fixture-Initial-Crawl.csv",
      },
      {
        url: `${baseUrl}/rooms-suites`,
        statusCode: 200,
        title: `Harborview Rooms & Luxury Suites in Boston | ${profile.name} Official Site & Direct Booking Rates`,
        metaDescription: "Explore spacious Boston Harbor suites.",
        h1s: ["Luxury Rooms & Suites", "Featured Penthouse Collection"],
        headings: [
          { level: 1, text: "Luxury Rooms & Suites" },
          { level: 1, text: "Featured Penthouse Collection" },
          { level: 3, text: "Presidential Harbor Suite" },
        ],
        wordCount: 640,
        canonical: `${baseUrl}/rooms-suites`,
        metaRobots: "index, follow",
        inSitemap: true,
        clickDepth: 1,
        internalInlinks: 9,
        internalOutlinks: [{ target: `${baseUrl}/`, anchor: "Home", isNav: true }],
        images: [{ src: `${baseUrl}/suite-king.jpg`, alt: "IMG_4021", sizeKb: 310, width: 1600, height: 1066 }],
        jsonLdTypes: ["LodgingBusiness"],
        jsonLdRaw: [],
        bodySample: "Explore spacious Boston Harbor suites with floor-to-ceiling windows, marble soaking tubs, and private balconies overlooking the Atlantic.",
        sourceFile: "QA-Fixture-Initial-Crawl.csv",
      },
      {
        url: `${baseUrl}/rooms-suites-copy`,
        statusCode: 200,
        title: `Harborview Rooms & Luxury Suites in Boston | ${profile.name}`,
        metaDescription: "Explore spacious Boston Harbor suites.",
        h1s: ["Luxury Rooms & Suites"],
        headings: [
          { level: 1, text: "Luxury Rooms & Suites" },
          { level: 2, text: "Presidential Harbor Suite" },
        ],
        wordCount: 610,
        canonical: `${baseUrl}/rooms-suites-copy`,
        metaRobots: "index, follow",
        inSitemap: true,
        clickDepth: 4,
        internalInlinks: 0,
        internalOutlinks: [],
        images: [],
        jsonLdTypes: [],
        jsonLdRaw: [],
        bodySample: "Explore spacious Boston Harbor suites with floor-to-ceiling windows, marble soaking tubs, and private balconies overlooking the Atlantic.",
        sourceFile: "QA-Fixture-Initial-Crawl.csv",
      },
      {
        url: `${baseUrl}/legacy-promo-2024`,
        statusCode: 404,
        title: "",
        metaDescription: "",
        h1s: [],
        headings: [],
        wordCount: 0,
        canonical: "",
        metaRobots: "noindex, nofollow",
        inSitemap: true,
        clickDepth: 3,
        internalInlinks: 1,
        internalOutlinks: [],
        images: [],
        jsonLdTypes: [],
        jsonLdRaw: [],
        bodySample: "",
        sourceFile: "QA-Fixture-Initial-Crawl.csv",
      },
    ],
    reAuditPages: [
      {
        url: `${baseUrl}/`,
        statusCode: 200,
        title: `${profile.name} | Luxury Waterfront Hotel in Boston`,
        metaDescription: `Book direct at ${profile.name} for waterfront suites, rooftop seafood dining, and signature Boston Harbor wedding venues.`,
        h1s: [`${profile.name} — Luxury Boston Waterfront Hotel`],
        headings: [
          { level: 1, text: `${profile.name} — Luxury Boston Waterfront Hotel` },
          { level: 2, text: "Harborview Rooms & Suites" },
        ],
        wordCount: 890,
        canonical: `${baseUrl}/`,
        metaRobots: "index, follow",
        inSitemap: true,
        clickDepth: 0,
        internalInlinks: 22,
        internalOutlinks: [],
        images: [{ src: `${baseUrl}/hero-harbor.webp`, alt: "Panoramic Boston Harbor view from hotel terrace", sizeKb: 112 }],
        jsonLdTypes: ["Hotel", "Restaurant", "FAQPage", "BreadcrumbList"],
        jsonLdRaw: [],
        bodySample: `Discover luxury waterfront accommodations at ${profile.name}.`,
        isReAudit: true,
        sourceFile: "QA-Fixture-ReAudit-Crawl.csv",
      },
    ],
    backlinks: [
      {
        domain: "bostonmagazine.com",
        authorityScore: 68,
        backlinksCount: 4,
        competitorMatches: ["harborviewboston.example.com", "seaportluxuryhotel.example.com"],
        targetLinked: false,
        category: "Regional Lifestyle & Dining",
        tier: "Tier 1 (AS 40+)",
        status: "Awaiting",
        sourceFile: "QA-Fixture-Backlinks.csv",
      },
      {
        domain: "meetboston.com",
        authorityScore: 61,
        backlinksCount: 7,
        competitorMatches: ["harborviewboston.example.com"],
        targetLinked: true,
        category: "CVB & Tourism Board",
        tier: "Tier 1 (AS 40+)",
        status: "Completed",
        sourceFile: "QA-Fixture-Backlinks.csv",
      },
      {
        domain: "newenglandweddings.example.org",
        authorityScore: 28,
        backlinksCount: 2,
        competitorMatches: ["seaportluxuryhotel.example.com"],
        targetLinked: false,
        category: "Bridal & Venue Directory",
        tier: "Tier 2 (AS 15-39)",
        status: "Awaiting",
        sourceFile: "QA-Fixture-Backlinks.csv",
      },
      {
        domain: "harborfoodguide.example.net",
        authorityScore: 9,
        backlinksCount: 1,
        competitorMatches: ["beaconhillinn.example.com"],
        targetLinked: false,
        category: "Local Culinary Blog",
        tier: "Tier 3 (AS 6-14)",
        status: "Paid",
        sourceFile: "QA-Fixture-Backlinks.csv",
      },
      {
        domain: "lowqualityscraper-as3.example.info",
        authorityScore: 3,
        backlinksCount: 12,
        competitorMatches: ["beaconhillinn.example.com"],
        targetLinked: false,
        category: "Low Authority Aggregator",
        tier: "Tier 3 (AS 6-14)",
        status: "Declined",
        sourceFile: "QA-Fixture-Backlinks.csv",
      },
    ],
    citations: [
      {
        directory: "Google Business Profile",
        listedName: profile.nap.name,
        listedAddress: profile.nap.address,
        listedPhone: profile.nap.phone,
        listedWebsite: profile.nap.website,
        listingUrl: "https://maps.google.com/?cid=1001",
        sourceFile: "QA-Fixture-Citations.csv",
      },
      {
        directory: "TripAdvisor",
        listedName: `${profile.nap.name} Boston`,
        listedAddress: "210 Atlantic Avenue, Boston, MA 02110",
        listedPhone: "(617) 555-0100",
        listedWebsite: profile.nap.website,
        listingUrl: "https://tripadvisor.com/Hotel_Review-1001",
        sourceFile: "QA-Fixture-Citations.csv",
      },
      {
        directory: "Apple Maps",
        listedName: profile.nap.name,
        listedAddress: profile.nap.address,
        listedPhone: profile.nap.phone,
        listedWebsite: "http://grandharborhotel.example.com",
        listingUrl: "https://maps.apple.com/?auid=1001",
        sourceFile: "QA-Fixture-Citations.csv",
      },
    ],
    analytics: {
      organicSessionsCurrent: 18420,
      organicSessionsPrevious: 15900,
      organicSessionsBaseline: 12100,
      organicRevenueCurrent: 142500,
      gscClicksCurrent: 11240,
      gscClicksPrevious: 9680,
      gscImpressionsCurrent: 284000,
      gscImpressionsPrevious: 239500,
      sourceFile: "QA-Fixture-GA4-GSC.csv",
    },
    ingestLogs: [
      {
        id: "qa-fixture-bundle",
        filename: "Labeled QA Verification Fixture Bundle (Demo)",
        detectedType: "semrush_positions",
        rowsAccepted: 25,
        duplicatesRemoved: 0,
        ingestedAt: now,
        isSampleFixture: true,
      },
    ],
  };
}

interface HospitalityStoreContextValue {
  hydrated: boolean;
  properties: HospitalityPropertyProfile[];
  activeProperty: HospitalityPropertyProfile;
  datasets: HospitalityDatasetBundle;
  exportRecords: Record<number, DeliverableExportRecord>;
  selectProperty: (propertyId: string) => void;
  createProperty: (input: {
    name: string;
    domain: string;
    nameCode?: string;
    propertyType?: HospitalityPropertyProfile["propertyType"];
    baselineCohort?: HospitalityPropertyProfile["baselineCohort"];
  }) => void;
  updateActiveProperty: (patch: Partial<HospitalityPropertyProfile>) => void;
  ingestFiles: (
    files: File[],
    opts?: { forceReAuditCrawl?: boolean }
  ) => Promise<IngestFileLog[]>;
  updateDatasets: (
    updater: (prev: HospitalityDatasetBundle) => HospitalityDatasetBundle
  ) => void;
  updateBacklinkStatus: (domain: string, status: BacklinkExecutionStatus) => void;
  recordDeliverableExport: (
    deliverableNumber: number,
    id: string,
    filename: string,
    qaStatus: "green" | "amber" | "red"
  ) => void;
  loadQaSampleFixture: () => void;
  clearDatasets: () => void;
}

const ACTIVE_PROP_STORAGE_KEY = "seo-studio:hospitality-active-prop-id";

const defaultProp = createDefaultPropertyProfile();

const HospitalityStoreContext = React.createContext<HospitalityStoreContextValue>({
  hydrated: false,
  properties: [defaultProp],
  activeProperty: defaultProp,
  datasets: createEmptyDatasetBundle(),
  exportRecords: {},
  selectProperty: () => {},
  createProperty: () => {},
  updateActiveProperty: () => {},
  ingestFiles: async () => [],
  updateDatasets: () => {},
  updateBacklinkStatus: () => {},
  recordDeliverableExport: () => {},
  loadQaSampleFixture: () => {},
  clearDatasets: () => {},
});

export function HospitalityProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = React.useState(false);
  const [workspaces, setWorkspaces] = React.useState<Record<string, StoredPropertyState>>(() => ({
    [defaultProp.id]: {
      propertyId: defaultProp.id,
      profile: defaultProp,
      datasets: createEmptyDatasetBundle(),
      exports: {},
    },
  }));
  const [activeId, setActiveId] = React.useState<string>(defaultProp.id);

  // Hydrate from IndexedDB on mount
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const db = getDb();
        if (db) {
          const all = await db.workspaces.toArray();
          if (!cancelled && all.length > 0) {
            const map: Record<string, StoredPropertyState> = {};
            for (const item of all) {
              map[item.propertyId] = item;
            }
            setWorkspaces(map);
            const savedActive = window.localStorage.getItem(ACTIVE_PROP_STORAGE_KEY);
            if (savedActive && map[savedActive]) {
              setActiveId(savedActive);
            } else {
              setActiveId(all[0]!.propertyId);
            }
          }
        }
      } catch {
        // Fallback to in-memory default if IndexedDB is restricted
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistWorkspace = React.useCallback((state: StoredPropertyState) => {
    const db = getDb();
    if (!db) return;
    void db.workspaces.put(state).catch(() => {});
  }, []);

  const activeWorkspace = workspaces[activeId] ?? Object.values(workspaces)[0]!;

  const selectProperty = React.useCallback((propertyId: string) => {
    setActiveId(propertyId);
    try {
      window.localStorage.setItem(ACTIVE_PROP_STORAGE_KEY, propertyId);
    } catch {
      // ignore
    }
  }, []);

  const createProperty = React.useCallback(
    (input: {
      name: string;
      domain: string;
      nameCode?: string;
      propertyType?: HospitalityPropertyProfile["propertyType"];
      baselineCohort?: HospitalityPropertyProfile["baselineCohort"];
    }) => {
      const id = `prop-${Date.now().toString(36)}`;
      const cleanDomain = input.domain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
      const profile = createDefaultPropertyProfile({
        id,
        name: input.name.trim() || "New Hotel Property",
        domain: cleanDomain || "hotel.example.com",
        nameCode:
          input.nameCode?.trim().toUpperCase() ||
          input.name
            .replace(/[^A-Za-z]/g, "")
            .slice(0, 5)
            .toUpperCase() ||
          "HOTEL",
        propertyType: input.propertyType ?? "Branded",
        baselineCohort: input.baselineCohort ?? "current",
        nap: {
          name: input.name.trim() || "New Hotel Property",
          address: "",
          phone: "",
          website: `https://${cleanDomain || "hotel.example.com"}`,
        },
      });
      const nextWs: StoredPropertyState = {
        propertyId: id,
        profile,
        datasets: createEmptyDatasetBundle(),
        exports: {},
      };
      setWorkspaces((prev) => ({ ...prev, [id]: nextWs }));
      setActiveId(id);
      persistWorkspace(nextWs);
      try {
        window.localStorage.setItem(ACTIVE_PROP_STORAGE_KEY, id);
      } catch {
        // ignore
      }
    },
    [persistWorkspace]
  );

  const updateActiveProperty = React.useCallback(
    (patch: Partial<HospitalityPropertyProfile>) => {
      setWorkspaces((prev) => {
        const curr = prev[activeId];
        if (!curr) return prev;
        const updatedProfile: HospitalityPropertyProfile = {
          ...curr.profile,
          ...patch,
          slug:
            patch.name && !patch.slug
              ? patch.name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, "") || curr.profile.slug
              : (patch.slug ?? curr.profile.slug),
          updatedAt: new Date().toISOString(),
        };
        const nextWs: StoredPropertyState = { ...curr, profile: updatedProfile };
        persistWorkspace(nextWs);
        return { ...prev, [activeId]: nextWs };
      });
    },
    [activeId, persistWorkspace]
  );

  const ingestFiles = React.useCallback(
    async (files: File[], opts?: { forceReAuditCrawl?: boolean }): Promise<IngestFileLog[]> => {
      const buffers: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const file of files) {
        const ab = await file.arrayBuffer();
        buffers.push({ name: file.name, bytes: new Uint8Array(ab) });
      }

      const logs: IngestFileLog[] = [];
      setWorkspaces((prev) => {
        const curr = prev[activeId];
        if (!curr) return prev;
        let bundle = curr.datasets;
        for (const item of buffers) {
          const res = ingestUniversalFile(bundle, item.name, item.bytes, opts);
          bundle = res.next;
          logs.push(res.log);
        }
        const nextWs: StoredPropertyState = { ...curr, datasets: bundle };
        persistWorkspace(nextWs);
        return { ...prev, [activeId]: nextWs };
      });
      return logs;
    },
    [activeId, persistWorkspace]
  );

  const updateDatasets = React.useCallback(
    (updater: (prev: HospitalityDatasetBundle) => HospitalityDatasetBundle) => {
      setWorkspaces((prev) => {
        const curr = prev[activeId];
        if (!curr) return prev;
        const nextDatasets = updater(curr.datasets);
        const nextWs: StoredPropertyState = { ...curr, datasets: nextDatasets };
        persistWorkspace(nextWs);
        return { ...prev, [activeId]: nextWs };
      });
    },
    [activeId, persistWorkspace]
  );

  const updateBacklinkStatus = React.useCallback(
    (domain: string, status: BacklinkExecutionStatus) => {
      updateDatasets((prev) => ({
        ...prev,
        backlinks: prev.backlinks.map((b) =>
          b.domain.toLowerCase() === domain.toLowerCase() ? { ...b, status } : b
        ),
      }));
    },
    [updateDatasets]
  );

  const recordDeliverableExport = React.useCallback(
    (
      deliverableNumber: number,
      id: string,
      filename: string,
      qaStatus: "green" | "amber" | "red"
    ) => {
      setWorkspaces((prev) => {
        const curr = prev[activeId];
        if (!curr) return prev;
        const nextExports: Record<number, DeliverableExportRecord> = {
          ...curr.exports,
          [deliverableNumber]: {
            deliverableNumber,
            id,
            filename,
            qaStatus,
            lastExportedAt: new Date().toISOString(),
          },
        };
        const nextWs: StoredPropertyState = { ...curr, exports: nextExports };
        persistWorkspace(nextWs);
        return { ...prev, [activeId]: nextWs };
      });
    },
    [activeId, persistWorkspace]
  );

  const loadQaSampleFixture = React.useCallback(() => {
    setWorkspaces((prev) => {
      const curr = prev[activeId];
      if (!curr) return prev;
      const nextWs: StoredPropertyState = {
        ...curr,
        datasets: buildLabeledQaSampleFixture(curr.profile),
      };
      persistWorkspace(nextWs);
      return { ...prev, [activeId]: nextWs };
    });
  }, [activeId, persistWorkspace]);

  const clearDatasets = React.useCallback(() => {
    setWorkspaces((prev) => {
      const curr = prev[activeId];
      if (!curr) return prev;
      const nextWs: StoredPropertyState = {
        ...curr,
        datasets: createEmptyDatasetBundle(),
      };
      persistWorkspace(nextWs);
      return { ...prev, [activeId]: nextWs };
    });
  }, [activeId, persistWorkspace]);

  const properties = React.useMemo(
    () => Object.values(workspaces).map((w) => w.profile),
    [workspaces]
  );

  const value: HospitalityStoreContextValue = {
    hydrated,
    properties,
    activeProperty: activeWorkspace.profile,
    datasets: activeWorkspace.datasets,
    exportRecords: activeWorkspace.exports,
    selectProperty,
    createProperty,
    updateActiveProperty,
    ingestFiles,
    updateDatasets,
    updateBacklinkStatus,
    recordDeliverableExport,
    loadQaSampleFixture,
    clearDatasets,
  };

  return (
    <HospitalityStoreContext.Provider value={value}>
      {children}
    </HospitalityStoreContext.Provider>
  );
}

export function useHospitalityStore(): HospitalityStoreContextValue {
  return React.useContext(HospitalityStoreContext);
}
