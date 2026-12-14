import fs from "node:fs";
import path from "node:path";

export interface PropertyRecord {
  id: string;
  domain: string;
  defaultVerticalMode: "auto" | "universal" | "hotel";
  crawlConfig: { maxUrls: number; concurrency: number };
  localInferenceConsent: boolean;
  createdAt: string;
}

export interface CrawlRunRecord {
  runId: string;
  propertyId: string;
  domain: string;
  status: "queued" | "running" | "completed" | "failed";
  startedAt: string;
  completedAt: string | null;
  pagesCrawled: number;
  healthScore: number | null;
  graphSummary: Record<string, unknown>;
}

export interface PageAuditRecord {
  runId: string;
  url: string;
  canonicalUrl: string | null;
  statusCode: number;
  depth: number;
  inboundLinks: number;
  outboundLinks: number;
  score: number;
  issuesJson: Array<{ issueId: string; severity: string; provenance?: string }>;
  provenanceSummary: { measured: number; estimated: number; unavailable: number };
}

export interface AuditDiffRecord {
  runId: string;
  prevRunId: string;
  newIssuesCount: number;
  resolvedIssuesCount: number;
  scoreDelta: number;
  regressionsJson: Array<{ url: string; issueId: string; severity: string }>;
  createdAt: string;
}

interface StoreShape {
  properties: PropertyRecord[];
  crawlRuns: CrawlRunRecord[];
  pageAudits: PageAuditRecord[];
  auditDiffs: AuditDiffRecord[];
}

const DEFAULT_STORE_PATH = process.env.VERCEL
  ? path.join("/tmp", ".seo-studio-data", "crawl-store.json")
  : path.join(process.cwd(), ".seo-studio-data", "crawl-store.json");

function readStore(storePath = DEFAULT_STORE_PATH): StoreShape {
  try {
    if (fs.existsSync(storePath)) {
      return JSON.parse(fs.readFileSync(storePath, "utf8")) as StoreShape;
    }
  } catch {
    // ignore corrupt store and reinitialize
  }
  return memoryStore ?? { properties: [], crawlRuns: [], pageAudits: [], auditDiffs: [] };
}

let memoryStore: StoreShape | null = null;

function writeStore(data: StoreShape, storePath = DEFAULT_STORE_PATH): void {
  memoryStore = data;
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // Read-only filesystem fallback: keep in-memory store
  }
}

export function upsertProperty(
  domain: string,
  opts?: Partial<Omit<PropertyRecord, "id" | "domain" | "createdAt">>,
  storePath = DEFAULT_STORE_PATH
): PropertyRecord {
  const store = readStore(storePath);
  const normalized = domain.trim().toLowerCase().replace(/^www\./, "");
  let existing = store.properties.find((p) => p.domain === normalized);
  if (!existing) {
    existing = {
      id: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      domain: normalized,
      defaultVerticalMode: opts?.defaultVerticalMode ?? "auto",
      crawlConfig: opts?.crawlConfig ?? { maxUrls: 250, concurrency: 4 },
      localInferenceConsent: opts?.localInferenceConsent ?? false,
      createdAt: new Date().toISOString(),
    };
    store.properties.push(existing);
  } else if (opts) {
    Object.assign(existing, opts);
  }
  writeStore(store, storePath);
  return existing;
}

export function saveCrawlRun(
  run: CrawlRunRecord,
  pages: PageAuditRecord[],
  diff?: AuditDiffRecord | null,
  storePath = DEFAULT_STORE_PATH
): void {
  const store = readStore(storePath);
  store.crawlRuns = store.crawlRuns.filter((r) => r.runId !== run.runId);
  store.crawlRuns.unshift(run);
  store.pageAudits = store.pageAudits.filter((p) => p.runId !== run.runId).concat(pages);
  if (diff) {
    store.auditDiffs = store.auditDiffs.filter((d) => d.runId !== diff.runId);
    store.auditDiffs.unshift(diff);
  }
  writeStore(store, storePath);
}

export function getLatestRunsForDomain(domain: string, storePath = DEFAULT_STORE_PATH): {
  runs: CrawlRunRecord[];
  latestPages: PageAuditRecord[];
  latestDiff: AuditDiffRecord | null;
} {
  const store = readStore(storePath);
  const normalized = domain.trim().toLowerCase().replace(/^www\./, "");
  const runs = store.crawlRuns.filter((r) => r.domain === normalized);
  const latest = runs[0];
  const latestPages = latest ? store.pageAudits.filter((p) => p.runId === latest.runId) : [];
  const latestDiff = latest ? store.auditDiffs.find((d) => d.runId === latest.runId) ?? null : null;
  return { runs, latestPages, latestDiff };
}
