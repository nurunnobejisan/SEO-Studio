/**
 * Tenant visibility for the shared JSONL training store (WS1 PR 1c).
 *
 * `Principal.organizationId` is an opaque org key; v4 operator rows use the
 * mapped `public.clients.id`. Both are accepted when checking visibility so
 * older studio captures stay readable by their owner while operator triples
 * remain isolated to the same organization.
 */

import "server-only";
import type { OperatorSupabaseClient } from "../../../healing/supabase-adapters.ts";
import type { Principal } from "../../../platform/index.ts";
import { getSupabase, isSupabaseConfigured } from "../supabase.ts";

let clientOverride: OperatorSupabaseClient | null = null;

/** Test seam: inject a fake client for the lifetime of a test. */
export function setOperatorClientForTests(client: OperatorSupabaseClient | null): void {
  clientOverride = client;
}

/** Request-scoped service client. Never stored in a module-level singleton. */
export function operatorClient(): OperatorSupabaseClient {
  if (clientOverride) return clientOverride;
  if (!isSupabaseConfigured()) {
    throw new Error("operator state requires Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  }
  return getSupabase() as unknown as OperatorSupabaseClient;
}

export async function tenantIdsForPrincipal(
  principal: Principal,
  client?: OperatorSupabaseClient,
): Promise<string[]> {
  const organizationId = principal.organizationId;
  if (!organizationId) return [];
  const ids = new Set<string>([organizationId]);

  const resolved =
    client ?? (isSupabaseConfigured() ? (getSupabase() as unknown as OperatorSupabaseClient) : null);
  if (resolved) {
    const { data, error } = await resolved
      .from("client_members")
      .select("client_id")
      .eq("organization_id", organizationId);
    if (!error) {
      for (const row of data ?? []) {
        if (row.client_id) ids.add(String(row.client_id));
      }
    }
  }
  return [...ids];
}

export function visibleToTenants(
  triple: { tenantId?: string },
  allowed: ReadonlySet<string>,
): boolean {
  return Boolean(triple.tenantId && allowed.has(triple.tenantId));
}
