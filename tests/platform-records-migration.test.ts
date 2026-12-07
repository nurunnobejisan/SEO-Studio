import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0013_platform_records.sql", import.meta.url),
  "utf8",
);

describe("platform persistence records migration", () => {
  it("stores only known, workspace-scoped persistence collections", () => {
    expect(SQL).toContain("create table if not exists public.platform_records");
    expect(SQL).toContain("primary key (workspace_id, collection, record_key)");
    expect(SQL).toContain("references public.workspaces(id) on delete cascade");
    expect(SQL).toContain("jsonb_typeof(payload) = 'object'");
    expect(SQL).toContain("alter table public.platform_records enable row level security");
  });

  it("uses workspace membership and editor-level writes", () => {
    expect(SQL).toContain("public.is_workspace_member(workspace_id)");
    expect(SQL).toContain("public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[])");
  });

  it("prevents updates and deletes to the audit-log collection", () => {
    expect(SQL).toContain("create or replace function public.set_platform_record_updated_at()");
    expect(SQL).toContain("create or replace function public.prevent_platform_audit_log_mutation()");
    expect(SQL).toContain("if old.collection = 'audit_log'");
    expect(SQL).toContain("before update or delete on public.platform_records");
  });
});
