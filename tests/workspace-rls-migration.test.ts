import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0010_workspace_rls.sql", import.meta.url),
  "utf8",
);
const CORE_SQL = readFileSync(
  new URL("../supabase/migrations/0009_core_audit.sql", import.meta.url),
  "utf8",
);

const WORKSPACE_TABLES = [
  "workspaces",
  "workspace_members",
  "sites",
  "audit_crawl_runs",
  "page_snapshots",
  "audit_issues",
  "cms_patch_revisions",
  "workspace_audit_log",
] as const;

describe("workspace RLS migration", () => {
  it("enables RLS for every Track 1 table and keeps policies idempotent", () => {
    for (const table of WORKSPACE_TABLES) {
      expect(CORE_SQL).toContain(`create table if not exists public.${table}`);
      expect(SQL).toContain(`alter table public.${table} enable row level security;`);
    }
    expect(SQL.match(/drop policy if exists/g)?.length).toBeGreaterThanOrEqual(WORKSPACE_TABLES.length);
  });

  it("checks authenticated membership and allowed roles in helper functions", () => {
    expect(SQL).toContain("create or replace function public.is_workspace_member(ws_id uuid)");
    expect(SQL).toContain("create or replace function public.has_workspace_role(ws_id uuid, allowed_roles text[])");
    expect(SQL).toContain("security definer");
    expect(SQL).toContain("set search_path = public");
    expect(SQL).toContain("wm.user_id = auth.uid()");
    expect(SQL).toContain("wm.role = any (allowed_roles)");
    expect(SQL).toContain("revoke all on function public.is_workspace_member(uuid) from public, anon");
  });

  it("isolates CRUD policies by workspace and role", () => {
    expect(SQL).toContain("public.is_workspace_member(workspace_id)");
    expect(SQL).toContain("public.has_workspace_role(workspace_id, array[''owner'', ''admin'', ''editor'']::text[])");
    expect(SQL).toContain("public.has_workspace_role(workspace_id, array[''owner'', ''admin'']::text[])");
  });

  it("keeps the audit log append-only for authenticated and anonymous roles", () => {
    expect(SQL).toContain("workspace_audit_log_insert_editor");
    expect(SQL).toContain("workspace_audit_log_select_member");
    expect(SQL).toContain("revoke update, delete, truncate on public.workspace_audit_log from authenticated, anon");
  });
});
