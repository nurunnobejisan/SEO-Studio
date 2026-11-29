/**
 * WS1 PR 1a — static assertions on supabase/migrations/0006_operator_v4.sql.
 *
 * There is no live database in CI, so the RLS half of the tenant-isolation
 * guarantee (the repository half lives in tests/operator-tenant-isolation.test.ts)
 * is asserted structurally: every operator table must have RLS enabled and a
 * tenant-isolation policy that checks both the JWT tenant claim and the
 * properties.client_id relationship (ADR-v4-00 §2.2).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  new URL("../supabase/migrations/0006_operator_v4.sql", import.meta.url),
  "utf8",
);

const TENANT_TABLES = [
  "client_members",
  "operator_schedules",
  "operator_runs",
  "healing_issues",
  "fix_proposals",
  "approvals",
  "training_triples",
  "rollback_snapshots",
  "deployments",
  "deployment_outcomes",
  "operator_events",
] as const;

const UNIQUE_CONSTRAINTS: Record<string, string> = {
  client_members: "(organization_id, client_id)",
  operator_schedules: "(tenant_id, property_id, preset)",
  operator_runs: "(tenant_id, property_id, batch_id)",
  healing_issues: "(tenant_id, property_id, issue_key)",
  training_triples: "(tenant_id, property_id, proposal_id, decision)",
  rollback_snapshots: "(tenant_id, property_id, target_url, version)",
  deployments: "(tenant_id, property_id, idempotency_key)",
  deployment_outcomes: "(tenant_id, property_id, deployment_id, change_id)",
};

/** Extract a single SQL statement (create policy / alter table / unique …). */
function statementFor(pattern: RegExp): string | null {
  return SQL.match(pattern)?.[0] ?? null;
}

describe("0006_operator_v4.sql — every tenant table is RLS-isolated", () => {
  it("creates all operator tables", () => {
    for (const table of TENANT_TABLES) {
      expect(SQL).toContain(`create table if not exists public.${table}`);
    }
  });

  it("enables row level security on every tenant table", () => {
    for (const table of TENANT_TABLES) {
      expect(
        statementFor(new RegExp(`alter table public\\.${table} enable row level security;`)),
        `${table} must enable RLS`,
      ).not.toBeNull();
    }
  });

  it("gives every non-append-only table a tenant_isolation policy checking claim + property ownership", () => {
    const policyTables = TENANT_TABLES.filter((t) => t !== "client_members" && t !== "operator_events");
    for (const table of policyTables) {
      const policy = statementFor(
        new RegExp(`create policy tenant_isolation on public\\.${table}[\\s\\S]*?;`),
      );
      expect(policy, `${table} must have a tenant_isolation policy`).not.toBeNull();
      expect(policy!).toContain("public.jwt_tenant_id()");
      expect(policy!).toContain("p.client_id = ");
      // `using` and `with check` must both carry the isolation predicate.
      expect(policy!).toContain("using (tenant_id =");
      expect(policy!).toContain("with check (tenant_id =");
    }
  });

  it("keeps operator_events append-only (insert + select policies only)", () => {
    expect(SQL).toContain("create policy operator_events_tenant_insert on public.operator_events");
    expect(SQL).toContain("create policy operator_events_tenant_select on public.operator_events");
    // No update/delete policy may exist, and the privileges are revoked too.
    expect(SQL).not.toMatch(/create policy \w+ on public\.operator_events\s+for (update|delete)/);
    expect(SQL).toContain("revoke update, delete on public.operator_events");
  });

  it("scopes client_members reads to the JWT tenant claim", () => {
    const policy = statementFor(/create policy client_members_tenant_select on public\.client_members[\s\S]*?;/);
    expect(policy).not.toBeNull();
    expect(policy!).toContain("client_id = public.jwt_tenant_id()");
  });

  it("declares the uniqueness constraints the lease/idempotency design relies on", () => {
    for (const [table, columns] of Object.entries(UNIQUE_CONSTRAINTS)) {
      const tableSql = statementFor(
        new RegExp(`create table if not exists public\\.${table} \\([\\s\\S]*?\\n\\);`),
      );
      expect(tableSql, `${table} must declare unique ${columns}`).not.toBeNull();
      expect(tableSql!).toContain(`unique ${columns}`);
    }
  });

  it("makes training-triple capture idempotent even for non-UUID proposal refs", () => {
    const tableSql = statementFor(
      /create table if not exists public\.training_triples \([\s\S]*?\n\);/,
    );
    expect(tableSql).toContain("unique (tenant_id, property_id, idempotency_key)");
    expect(tableSql).toContain("human_reviewed boolean not null default false");
  });

  it("declares a service-role-only atomic lease RPC for the signed tick", () => {
    const fn = statementFor(
      /create or replace function public\.operator_acquire_lease\([\s\S]*?\nend;\n\$\$;/,
    );
    expect(fn).not.toBeNull();
    expect(fn!).toContain("security definer");
    expect(fn!).toContain("on conflict (tenant_id, property_id, batch_id) do nothing");
    expect(fn!).toContain("s.enabled");
    expect(fn!).toContain("s.lease_until is null or s.lease_until <= now()");
    expect(SQL).toMatch(
      /grant execute on function public\.operator_acquire_lease\(uuid, uuid, uuid, text, text, timestamptz\)\s+to service_role;/,
    );
    expect(SQL).toMatch(
      /revoke all on function public\.operator_acquire_lease\(uuid, uuid, uuid, text, text, timestamptz\)\s+from public, anon, authenticated;/,
    );
  });

  it("keeps the ADR §2.3 default autopilot policy", () => {
    expect(SQL).toContain('\'{"enabled":false,"maxRisk":"low"}\'::jsonb');
  });

  it("references the clients table with cascade deletes on every tenant_id", () => {
    const references = SQL.match(/tenant_id uuid not null references public\.clients\(id\) on delete cascade/g) ?? [];
    expect(references.length).toBe(TENANT_TABLES.length - 1); // client_members references via client_id
    expect(SQL).toContain("client_id uuid not null references public.clients(id) on delete cascade");
  });
});
