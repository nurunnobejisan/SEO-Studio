/** Static RLS/scope guard for the PR 1d digest migration (no live DB in CI). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0007_operator_digest.sql", import.meta.url),
  "utf8",
);

describe("WS1 PR 1d — digest migration", () => {
  it("scopes digest preferences to tenant + property with RLS", () => {
    expect(SQL).toContain("create table if not exists public.operator_digest_preferences");
    expect(SQL).toContain("tenant_id uuid not null references public.clients(id)");
    expect(SQL).toContain("property_id uuid not null references public.properties(id)");
    expect(SQL).toContain("unique (tenant_id, property_id)");
    expect(SQL).toContain("alter table public.operator_digest_preferences enable row level security");
    expect(SQL).toContain("p.id = operator_digest_preferences.property_id");
    expect(SQL).toContain("p.client_id = operator_digest_preferences.tenant_id");
    expect(SQL).toContain("using (tenant_id = public.jwt_tenant_id()");
    expect(SQL).toContain("with check (tenant_id = public.jwt_tenant_id()");
  });

  it("defaults the digest off", () => {
    expect(SQL).toContain("enabled boolean not null default false");
    expect(SQL).toContain("recipients text[] not null default '{}'");
  });
});
