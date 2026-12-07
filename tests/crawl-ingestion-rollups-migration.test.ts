/** Static guard for 0009 crawl ingestion / trend / retention PLpgSQL (no live DB in CI). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0009_crawl_ingestion_rollups.sql", import.meta.url),
  "utf8",
);

describe("0009 crawl ingestion rollups migration", () => {
  it("defines the three PLpgSQL routines with strict security settings", () => {
    expect(SQL).toContain("create or replace function public.ingest_crawl_batch(");
    expect(SQL).toContain("create or replace function public.get_workspace_seo_trends(");
    expect(SQL).toContain("create or replace function public.prune_old_snapshot_payloads(");

    const fnBlocks = SQL.split(/create or replace function /i).slice(1);
    expect(fnBlocks.length).toBe(3);
    for (const block of fnBlocks) {
      expect(block.toLowerCase()).toContain("security invoker");
      expect(block.toLowerCase()).toContain("set search_path = public, pg_temp");
      expect(block.toLowerCase()).toContain("language plpgsql");
    }
  });

  it("ingest_crawl_batch is atomic, locked, and validates inputs/state", () => {
    expect(SQL).toContain("pg_advisory_xact_lock(hashtextextended(p_crawl_run_id::text, 0))");
    expect(SQL).toContain("for update");
    expect(SQL).toContain("status not in ('pending', 'running')");
    expect(SQL).toContain("crawl run not found or not accessible");
    expect(SQL).toContain("p_pages must be a JSON array");
    expect(SQL).toContain("each page must include a non-empty url");
    expect(SQL).toContain("on conflict (crawl_run_id, url) do update");
    expect(SQL).toContain("'inserted_snapshots'");
    expect(SQL).toContain("'overall_score'");
    expect(SQL).toContain("'pillar_scores'");
  });

  it("trend rollup scopes by property and supports day/week windows", () => {
    expect(SQL).toContain("p_property_id uuid");
    expect(SQL).toContain("p_bucket must be day or week");
    expect(SQL).toContain("p_days must be between 1 and 365");
    expect(SQL).toContain("date_trunc(v_bucket, r.started_at)");
    expect(SQL).toContain("top_issue_codes");
    expect(SQL).toContain("critical_issues");
    expect(SQL).toContain("warning_issues");
    expect(SQL).toContain("info_issues");
  });

  it("retention prunes in bounded chunks and enforces minimum retention", () => {
    expect(SQL).toContain("p_retention_days must be at least 7");
    expect(SQL).toContain("p_batch_size must be between 1 and 5000");
    expect(SQL).toContain("limit v_batch_size");
    expect(SQL).toContain("for update");
    expect(SQL).toContain("pg_advisory_xact_lock(hashtextextended('prune_old_snapshot_payloads', 0))");
    expect(SQL).toContain("'pruned_rows'");
    expect(SQL).toContain("'bytes_reclaimed_estimate'");
    // preserves issues column (not nulled/emptied)
    expect(SQL).not.toContain("issues = '[]'::jsonb");
  });
});
