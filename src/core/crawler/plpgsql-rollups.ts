import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import type { CrawlPageRecord } from "./types";

export type IngestCrawlBatchResult = {
  crawl_run_id: string;
  inserted_snapshots: number;
  upserted_issues: number;
  overall_score: number;
  pillar_scores: {
    crawl: number;
    content: number;
    technical: number;
  };
  pages_crawled: number;
};

export type SeoTrendBucket = "day" | "week";

export interface SeoTrendRow {
  bucket_start: string;
  crawl_runs: number;
  pages_crawled: number;
  avg_overall_score: number;
  critical_issues: number;
  warning_issues: number;
  info_issues: number;
  top_issue_codes: Array<{ code: string; occurrences: number }>;
}

export interface PruneOldSnapshotPayloadsResult {
  pruned_rows: number;
  bytes_reclaimed_estimate: number;
  retention_days: number;
  batch_size: number;
  cutoff: string;
}

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured");
  }
  return getSupabase();
}

function toRpcPage(page: CrawlPageRecord): Record<string, unknown> {
  return {
    url: page.url,
    final_url: page.finalUrl,
    status_code: page.statusCode,
    redirect_chain: page.redirectChain,
    canonical: page.canonical,
    robots_meta: page.robotsMeta,
    title: page.title,
    meta_description: page.metaDescription,
    h1_h6: page.h1H6,
    word_count: page.wordCount,
    content_hash: page.contentHash,
    images: page.images,
    internal_links: page.internalLinks,
    external_links: page.externalLinks,
    hreflang: page.hreflang,
    json_ld: page.jsonLd,
    open_graph: page.openGraph,
    response_time_ms: page.responseTimeMs,
    depth: page.depth,
    in_sitemap: page.inSitemap,
    needs_js_rendering: page.needsJsRendering,
    issues: page.issues,
    crawled_at: page.crawledAt,
  };
}

/**
 * Atomically upserts crawl pages and rolls up crawl_runs counters/scores via PLpgSQL.
 * Falls back by throwing when Supabase is not configured (caller should use local storage path).
 */
export async function ingestCrawlBatchRpc(opts: {
  crawlRunId: string;
  pages: CrawlPageRecord[];
  issues?: Array<Record<string, unknown>>;
}): Promise<IngestCrawlBatchResult> {
  const db = requireSupabase();
  const { data, error } = await db.rpc("ingest_crawl_batch", {
    p_crawl_run_id: opts.crawlRunId,
    p_pages: opts.pages.map(toRpcPage),
    p_issues: opts.issues ?? [],
  });
  if (error) throw new Error(`ingest_crawl_batch failed: ${error.message}`);
  return data as IngestCrawlBatchResult;
}

export async function getWorkspaceSeoTrendsRpc(opts: {
  propertyId: string;
  bucket?: SeoTrendBucket;
  days?: number;
}): Promise<SeoTrendRow[]> {
  const db = requireSupabase();
  const { data, error } = await db.rpc("get_workspace_seo_trends", {
    p_property_id: opts.propertyId,
    p_bucket: opts.bucket ?? "day",
    p_days: opts.days ?? 30,
  });
  if (error) throw new Error(`get_workspace_seo_trends failed: ${error.message}`);
  return (data ?? []) as SeoTrendRow[];
}

export async function pruneOldSnapshotPayloadsRpc(opts?: {
  retentionDays?: number;
  batchSize?: number;
}): Promise<PruneOldSnapshotPayloadsResult> {
  const db = requireSupabase();
  const { data, error } = await db.rpc("prune_old_snapshot_payloads", {
    p_retention_days: opts?.retentionDays ?? 30,
    p_batch_size: opts?.batchSize ?? 500,
  });
  if (error) throw new Error(`prune_old_snapshot_payloads failed: ${error.message}`);
  return data as PruneOldSnapshotPayloadsResult;
}
