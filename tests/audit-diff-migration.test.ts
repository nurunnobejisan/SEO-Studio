import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0011_audit_diff.sql", import.meta.url),
  "utf8",
);

describe("get_audit_diff RPC migration", () => {
  it("uses a typed, invoker-security function and validates both run scopes", () => {
    expect(SQL).toContain("create or replace function public.get_audit_diff(p_run_a uuid, p_run_b uuid)");
    expect(SQL).toContain("returns jsonb");
    expect(SQL).toContain("security invoker");
    expect(SQL).toContain("set search_path = public");
    expect(SQL).toContain("if auth.uid() is null");
    expect(SQL).toContain("public.is_workspace_member(v_run_a.workspace_id)");
    expect(SQL).toContain("v_run_a.site_id <> v_run_b.site_id");
  });

  it("returns issue deltas, overall score delta, and per-pillar deltas", () => {
    expect(SQL).toContain("'new_issues', v_new_issues");
    expect(SQL).toContain("'resolved_issues', v_resolved_issues");
    expect(SQL).toContain("'persisting_issues', v_persisting_issues");
    expect(SQL).toContain("'score_delta', v_score_delta");
    expect(SQL).toContain("'pillar_deltas', v_pillar_deltas");
    expect(SQL).toContain("v_run_b.score - v_run_a.score");
  });

  it("exposes the RPC only to authenticated users", () => {
    expect(SQL).toContain("revoke all on function public.get_audit_diff(uuid, uuid) from public, anon");
    expect(SQL).toContain("grant execute on function public.get_audit_diff(uuid, uuid) to authenticated");
  });
});
