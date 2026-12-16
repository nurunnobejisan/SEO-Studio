export interface UnifiedAuditStageStatus {
  id: string;
  label: string;
  status: "queued" | "running" | "completed" | "error";
  durationMs?: number;
  summary?: string;
}

export interface UnifiedAuditIssue {
  id: string;
  title: string;
  severity: "critical" | "warning" | "passed" | "unavailable";
  category: "SEO" | "GEO" | "Technical" | "Schema" | "Content";
  provenance: "measured" | "estimated" | "unavailable";
  measured: string;
  evidence?: string;
  fix: string;
}

export interface UnifiedCrawlRow {
  url: string;
  status: number;
  title: string;
  wordCount: number;
  issueCount: number;
}

export interface UnifiedAuditSnapshot {
  id: string;
  url: string;
  hostname: string;
  timestamp: string;
  scores: {
    seo: number;
    geo: number;
    technical: number;
    schema: number;
  };
  provenanceCounts: {
    measured: number;
    estimated: number;
    unavailable: number;
  };
  latencyMs: number;
  serp: {
    title: string;
    titlePx: number;
    recommendedTitle: string;
    recommendedTitlePx: number;
    description: string;
    descriptionPx: number;
    recommendedDescription: string;
    recommendedDescriptionPx: number;
    h1: string;
    canonical: string;
    isBangla: boolean;
  };
  geo: {
    crawlers: Array<{ bot: string; status: "allowed" | "blocked" | "unspecified" }>;
    llmsTxtFound: boolean;
    llmsTxtDraft: string;
    citabilityScore: number;
  };
  schema: {
    detectedTypes: string[];
    rawBlocks: string[];
    recommendedJsonLd: string;
  };
  content: {
    wordCount: number;
    readingTimeMin: number;
    topKeywords: Array<{ term: string; count: number; densityPct: number }>;
    variables: {
      hotelName: string;
      brand: string;
      cityName: string;
    };
  };
  crawlRows: UnifiedCrawlRow[];
  securityHeaders?: Array<{ name: string; value: string; present: boolean }>;
  headings?: Array<{ level: number; text: string; length: number }>;
  verifiedLinks?: Array<{ href: string; text: string; isInternal: boolean; status: number }>;
  social?: { ogTitle: string; ogDescription: string; ogImage: string; twitterCard: string };
  psi?: {
    mobile?: { available: boolean; performanceScore?: number; lcp?: string; cls?: string; fcp?: string; ttfb?: string };
    desktop?: { available: boolean; performanceScore?: number; lcp?: string; cls?: string; fcp?: string; ttfb?: string };
  };
  issues: UnifiedAuditIssue[];
}

const DB_NAME = "seo_studio_unified_db";
const STORE_NAME = "unified_audits";
const DB_VERSION = 1;
const ACTIVE_KEY = "seo_studio_active_unified_audit_id";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function saveUnifiedAudit(snapshot: UnifiedAuditSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save audit"));
    });
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_KEY, snapshot.id);
    }
  } catch {
    // Fallback to localStorage if IndexedDB is blocked
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`unified_audit_${snapshot.id}`, JSON.stringify(snapshot));
        window.localStorage.setItem(ACTIVE_KEY, snapshot.id);
      } catch {
        // ignore quota errors
      }
    }
  }
}

export async function listUnifiedAudits(): Promise<UnifiedAuditSnapshot[]> {
  try {
    const db = await openDb();
    const items = await new Promise<UnifiedAuditSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as UnifiedAuditSnapshot[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Failed to list audits"));
    });
    return items.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 12);
  } catch {
    return [];
  }
}

export async function getActiveUnifiedAudit(): Promise<UnifiedAuditSnapshot | null> {
  if (typeof window === "undefined") return null;
  const activeId = window.localStorage.getItem(ACTIVE_KEY);
  const all = await listUnifiedAudits();
  if (activeId) {
    const match = all.find((item) => item.id === activeId);
    if (match) return match;
  }
  return all[0] ?? null;
}

export function clearActiveUnifiedAuditId(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(ACTIVE_KEY);
  }
}
