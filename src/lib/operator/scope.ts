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
