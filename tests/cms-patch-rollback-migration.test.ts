import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0012_cms_patch_rollback.sql", import.meta.url),
  "utf8",
);

describe("CMS patch rollback RPC migration", () => {
  it("uses a tightly scoped definer function with caller membership and role checks", () => {
    expect(SQL).toContain("create or replace function public.rollback_cms_patch(p_patch_id uuid, p_reason text)");
    expect(SQL).toContain("returns jsonb");
    expect(SQL).toContain("security definer");
    expect(SQL).toContain("set search_path = public");
    expect(SQL).toContain("public.is_workspace_member(v_patch.workspace_id)");
    expect(SQL).toContain("array['owner', 'admin', 'editor']::text[]");
  });

  it("accepts only deployed patches with an exact prior snapshot and atomically records restoration", () => {
    expect(SQL).toContain("for update");
    expect(SQL).toContain("if v_patch.status <> 'deployed'");
    expect(SQL).toContain("v_patch.previous_snapshot_id is null");
    expect(SQL).toContain("and page_url = v_patch.target_url");
    expect(SQL).toContain("'rollback'");
    expect(SQL).toContain("status = 'rolled_back'");
    expect(SQL).toContain("insert into public.workspace_audit_log");
    expect(SQL).toContain("exception\n    when others then\n      raise;");
  });

  it("makes repeated rollback calls idempotent and prevents direct status writes", () => {
    expect(SQL).toContain("if v_patch.status = 'rolled_back'");
    expect(SQL).toContain("'already_rolled_back', true");
    expect(SQL).toContain("revoke update on public.cms_patch_revisions from authenticated");
    expect(SQL).toContain("grant execute on function public.rollback_cms_patch(uuid, text) to authenticated");
  });
});
