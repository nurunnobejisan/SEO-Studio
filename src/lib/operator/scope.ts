/**
 * Tenant scope resolution for the v4 operator.
 *
 * ADR-v4-00 §2.2 (recommended default, flagged for operator sign-off in PR 1a):
 * `tenant_id = public.clients.id`, taken from the verified session's
 * `Principal.organizationId`. `property_id` comes from the property selected in
 * the workspace and is checked against `properties.client_id`.
 *
 * No module-level mutable state: every scope is an explicit value derived from
 * a verified request identity and passed into the repository.
 */

import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Principal } from "../../../platform/types.ts";
import type { TenantScope } from "./types.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Build a scope from a verified principal and the workspace's selected property. */
export function scopeFromPrincipal(
  principal: Principal,
  propertyId: string,
  targetUrl: string,
): TenantScope {
  if (!principal.id) {
    throw new Error("operator scope requires an authenticated principal");
  }
  if (!principal.organizationId || !isUuid(principal.organizationId)) {
    throw new Error("operator scope requires Principal.organizationId to be a client UUID");
  }
  if (!isUuid(propertyId)) {
    throw new Error("operator scope requires propertyId to be a UUID");
  }
  if (!targetUrl.trim()) {
    throw new Error("operator scope requires a targetUrl");
  }
  return { tenantId: principal.organizationId, propertyId, targetUrl: targetUrl.trim() };
}

/**
 * Repository-level check, in addition to RLS: the property must belong to the
 * tenant, and (when required) the principal must have a membership row.
 */
export async function verifyTenantScope(
  db: SupabaseClient,
  scope: TenantScope,
  options: { principal?: Principal; requireMembership?: boolean } = {},
): Promise<void> {
  const { data: propertyRow, error: propertyError } = await db
    .from("properties")
    .select("id")
    .eq("id", scope.propertyId)
    .eq("client_id", scope.tenantId)
    .maybeSingle();
  if (propertyError) {
    throw new Error(`tenant scope verification failed: ${propertyError.message}`);
  }
  if (!propertyRow) {
    throw new Error("property does not belong to the tenant");
  }

  if (!options.requireMembership) return;
  const principal = options.principal;
  if (!principal?.id) {
    throw new Error("membership verification requires an authenticated principal");
  }
  const { data: membership, error: membershipError } = await db
    .from("client_members")
    .select("organization_id")
    .eq("client_id", scope.tenantId)
    .eq("organization_id", principal.organizationId ?? principal.id)
    .maybeSingle();
  if (membershipError) {
    throw new Error(`operator membership verification failed: ${membershipError.message}`);
  }
  if (!membership) {
    throw new Error("principal is not a member of the tenant");
  }
}

/**
 * JWT-scoped client for request paths. The operator's token must carry a
 * `tenant_id` claim; RLS reads it from `request.jwt.claims`. The service-role
 * client from `@/lib/supabase` is never used in request paths.
 */
export function createTenantScopedClient(accessToken: string): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "tenant-scoped Supabase client requires SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  }
  if (!accessToken) {
    throw new Error("tenant-scoped Supabase client requires an operator JWT");
  }
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
