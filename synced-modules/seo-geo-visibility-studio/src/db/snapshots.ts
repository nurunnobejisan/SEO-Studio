import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { asc, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import type { FinalSeoGeoPayload } from '@/tasks/final-report/deckBuilder';
import { reportSnapshots, type ReportSnapshotRow } from './schema';

export interface SnapshotMetricsPoint {
  reportDate: string;
  visibilityScorePct: number;
  shareOfVoicePct: number;
  brandSentimentScore: number | null;
  netRefDomains: number;
}

export interface MetricDelta {
  current: number | null;
  previous: number | null;
  delta: number | null;
  direction: 'up' | 'down' | 'flat' | 'none';
}

export interface SnapshotTrendSummary {
  latestDate: string | null;
  previousDate: string | null;
  visibilityScore: MetricDelta;
  shareOfVoice: MetricDelta;
  brandSentiment: MetricDelta;
  netRefDomains: MetricDelta;
  history: SnapshotMetricsPoint[];
}

export function slugifyPropertyName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'property'
  );
}

export function extractSnapshotMetrics(
  payload: FinalSeoGeoPayload,
  reportDate: string
): SnapshotMetricsPoint {
  const clientSov = payload.aiVisibility.shareOfVoice.find((s) => s.isClient);
  return {
    reportDate,
    visibilityScorePct: Math.round(payload.aiVisibility.visibilityScorePct * 10) / 10,
    shareOfVoicePct: clientSov ? Math.round(clientSov.sovPct * 10) / 10 : 0,
    brandSentimentScore:
      payload.aiVisibility.brandSentimentScore !== null
        ? Math.round(payload.aiVisibility.brandSentimentScore * 10) / 10
        : null,
    netRefDomains: payload.backlinks.projectEndRefDomains,
  };
}

function buildMetricDelta(current: number | null, previous: number | null): MetricDelta {
  if (current === null || previous === null) {
    return { current, previous, delta: null, direction: 'none' };
  }
  const delta = Math.round((current - previous) * 10) / 10;
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  return { current, previous, delta, direction };
}

export function computeSnapshotDeltas(points: SnapshotMetricsPoint[]): SnapshotTrendSummary {
  const sorted = [...points].sort((a, b) => a.reportDate.localeCompare(b.reportDate));
  const latest = sorted.length > 0 ? sorted[sorted.length - 1]! : null;
  const previous = sorted.length > 1 ? sorted[sorted.length - 2]! : null;

  return {
    latestDate: latest?.reportDate ?? null,
    previousDate: previous?.reportDate ?? null,
    visibilityScore: buildMetricDelta(
      latest?.visibilityScorePct ?? null,
      previous?.visibilityScorePct ?? null
    ),
    shareOfVoice: buildMetricDelta(
      latest?.shareOfVoicePct ?? null,
      previous?.shareOfVoicePct ?? null
    ),
    brandSentiment: buildMetricDelta(
      latest?.brandSentimentScore ?? null,
      previous?.brandSentimentScore ?? null
    ),
    netRefDomains: buildMetricDelta(
      latest?.netRefDomains ?? null,
      previous?.netRefDomains ?? null
    ),
    history: sorted,
  };
}

const clientCache = new Map<string, { client: Client; initialized: Promise<void> }>();

function resolveDbUrl(customUrl?: string): string {
  if (customUrl) return customUrl;
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;
  const dataDir = path.join(process.cwd(), '.data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return `file:${path.join(dataDir, 'seo-geo-snapshots.db')}`;
}

async function getDb(customUrl?: string) {
  const url = resolveDbUrl(customUrl);
  let entry = clientCache.get(url);

  if (!entry) {
    const client = createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    const initialized = (async () => {
      await client.execute(`
        CREATE TABLE IF NOT EXISTS report_snapshots (
          id TEXT PRIMARY KEY,
          property_slug TEXT NOT NULL,
          property_name TEXT NOT NULL,
          report_date TEXT NOT NULL,
          visibility_score_pct REAL NOT NULL,
          share_of_voice_pct REAL NOT NULL,
          brand_sentiment_score REAL,
          net_ref_domains INTEGER NOT NULL,
          payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);
      await client.execute(`
        CREATE INDEX IF NOT EXISTS idx_report_snapshots_slug_date
        ON report_snapshots (property_slug, report_date)
      `);
    })();
    entry = { client, initialized };
    // Don't cache ephemeral :memory: clients across independent tests unless same URL
    if (url !== ':memory:') {
      clientCache.set(url, entry);
    }
  }

  await entry.initialized;
  return drizzle(entry.client);
}

export async function saveReportSnapshot(
  input: {
    propertySlug: string;
    reportDate: string;
    payload: FinalSeoGeoPayload;
  },
  customDbUrl?: string
): Promise<ReportSnapshotRow> {
  const db = await getDb(customDbUrl);
  const slug = slugifyPropertyName(input.propertySlug);
  const reportDate = input.reportDate.slice(0, 10);
  const id = `${slug}::${reportDate}`;
  const metrics = extractSnapshotMetrics(input.payload, reportDate);
  const nowIso = new Date().toISOString();

  const row: ReportSnapshotRow = {
    id,
    propertySlug: slug,
    propertyName: input.payload.propertyName,
    reportDate,
    visibilityScorePct: metrics.visibilityScorePct,
    shareOfVoicePct: metrics.shareOfVoicePct,
    brandSentimentScore: metrics.brandSentimentScore,
    netRefDomains: metrics.netRefDomains,
    payloadJson: JSON.stringify(input.payload),
    createdAt: nowIso,
  };

  await db
    .insert(reportSnapshots)
    .values(row)
    .onConflictDoUpdate({
      target: reportSnapshots.id,
      set: {
        propertyName: row.propertyName,
        visibilityScorePct: row.visibilityScorePct,
        shareOfVoicePct: row.shareOfVoicePct,
        brandSentimentScore: row.brandSentimentScore,
        netRefDomains: row.netRefDomains,
        payloadJson: row.payloadJson,
        createdAt: row.createdAt,
      },
    });

  return row;
}

export async function listPropertySnapshots(
  propertySlug: string,
  customDbUrl?: string
): Promise<ReportSnapshotRow[]> {
  const db = await getDb(customDbUrl);
  const slug = slugifyPropertyName(propertySlug);
  return db
    .select()
    .from(reportSnapshots)
    .where(eq(reportSnapshots.propertySlug, slug))
    .orderBy(asc(reportSnapshots.reportDate));
}

export async function getPropertyTrendSummary(
  propertySlug: string,
  customDbUrl?: string
): Promise<{
  latestPayload: FinalSeoGeoPayload | null;
  trends: SnapshotTrendSummary;
}> {
  const rows = await listPropertySnapshots(propertySlug, customDbUrl);
  const points: SnapshotMetricsPoint[] = rows.map((r) => ({
    reportDate: r.reportDate,
    visibilityScorePct: r.visibilityScorePct,
    shareOfVoicePct: r.shareOfVoicePct,
    brandSentimentScore: r.brandSentimentScore,
    netRefDomains: r.netRefDomains,
  }));

  const trends = computeSnapshotDeltas(points);
  let latestPayload: FinalSeoGeoPayload | null = null;
  if (rows.length > 0) {
    try {
      latestPayload = JSON.parse(rows[rows.length - 1]!.payloadJson) as FinalSeoGeoPayload;
    } catch {
      latestPayload = null;
    }
  }

  return { latestPayload, trends };
}
