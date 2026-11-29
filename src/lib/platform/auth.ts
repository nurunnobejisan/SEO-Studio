/**
 * Platform Authentication & Tenant Resolution Bridge (W0.3 / Phase 5.1)
 *
 * Maps an inbound Next.js request to a platform `Principal` with single-source
 * `organizationId` (= `tenant_id`).
 *
 * Production authentication paths (fail closed):
 *   1. Signed `cw_session` cookie verified with HMAC-SHA256 + `exp` + optional `org`.
 *   2. Supabase Auth JWT (`Authorization: Bearer <jwt>` or `sb-access-token` cookie)
 *      validated explicitly against Supabase Auth `/auth/v1/user`, with active
 *      organization membership resolved from `organization_memberships` or
 *      server-controlled `app_metadata.organization_id`. Unsigned cookies and raw
 *      client headers (`x-actor-role`, `user_metadata`, unverified JWT payloads)
 *      are never trusted.
 *
 * Local development only:
 *   With `PLATFORM_DEV_AUTH=1` (and `NODE_ENV !== "production"`), unsigned
 *   `cw_actor_*` cookies are accepted for UI role switching.
 */

import type { Principal, Role } from "../../../platform/index.ts";
import { devAuthEnabled, isRole, readCookie, SESSION_COOKIE, verifySessionToken } from "./session.ts";

export { isRole } from "./session.ts";

export interface PrincipalReader {
  header(name: string): string | null;
}

export interface SupabaseVerifiedIdentity {
  id: string;
  role: Role;
  organizationId?: string;
  authorizedOrganizations?: string[];
}

export type SupabaseJwtVerifier = (
  jwt: string,
  requestedTenantId?: string | null
) => Promise<SupabaseVerifiedIdentity | null>;

export interface PrincipalResolutionOptions {
  requestedTenantId?: string | null;
  verifySupabaseJwt?: SupabaseJwtVerifier;
}

export interface TenantAuthorizationResult {
  ok: boolean;
  status: 200 | 401 | 403;
  tenantId?: string;
  error?: string;
}

const JWT_SHAPE_RE = /^[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/;

function devPrincipal(reader: PrincipalReader): Principal {
  const pick = (cookieName: string): string | null => readCookie(reader.header("cookie"), cookieName);
  const role = pick("cw_actor_role");
  const organizationId = pick("cw_actor_org") || undefined;
  return {
    id: pick("cw_actor_id") || "",
    role: isRole(role) ? role : "viewer",
    ...(organizationId ? { organizationId } : {}),
  };
}

/**
 * Extract an explicit Supabase Auth JWT from `Authorization: Bearer <jwt>` or
 * `sb-access-token` cookie. Only JWT-shaped tokens (3 segments) are returned so
 * legacy static bearer operator tokens are never misread as JWTs.
 */
export function extractSupabaseJwtFromReader(reader: PrincipalReader): string | null {
  const authHeader = reader.header("authorization") ?? reader.header("Authorization") ?? "";
  if (/^Bearer\s+/i.test(authHeader)) {
    const candidate = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (JWT_SHAPE_RE.test(candidate)) {
      return candidate;
    }
  }

  const cookieHeader = reader.header("cookie");
  const sbAccess = readCookie(cookieHeader, "sb-access-token");
  if (sbAccess && JWT_SHAPE_RE.test(sbAccess.trim())) {
    return sbAccess.trim();
  }

  return null;
}

interface SupabaseAuthUserResponse {
  id?: unknown;
  email?: unknown;
  app_metadata?: Record<string, unknown>;
}

interface OrgMembershipRow {
  organization_id?: unknown;
  role?: unknown;
}

/**
 * Validate a Supabase Auth JWT explicitly against Supabase Auth `/auth/v1/user`
 * and resolve active organization membership from `public.organization_memberships`
 * (or server-controlled `app_metadata.organization_id`).
 */
export async function verifySupabaseAuthJwt(
  jwt: string,
  requestedTenantId?: string | null,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env
): Promise<SupabaseVerifiedIdentity | null> {
  if (!JWT_SHAPE_RE.test(jwt.trim())) {
    return null;
  }

  const supabaseUrl = (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const apiKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  if (!supabaseUrl || !apiKey) {
    return null;
  }

  let userData: SupabaseAuthUserResponse;
  try {
    const userRes = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${jwt}`,
        apikey: apiKey,
      },
      cache: "no-store",
    });
    if (!userRes.ok) {
      return null;
    }
    userData = (await userRes.json()) as SupabaseAuthUserResponse;
  } catch {
    return null;
  }

  const userId = typeof userData.id === "string" ? userData.id.trim() : "";
  if (!userId) {
    return null;
  }

  const email = typeof userData.email === "string" ? userData.email.trim() : "";
  const principalId = email || userId;

  // Query active organization memberships via PostgREST using the verified user id.
  let memberships: Array<{ organizationId: string; role: Role }> = [];
  try {
    const membershipHeaders: Record<string, string> = {
      apikey: apiKey,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY ? env.SUPABASE_SERVICE_ROLE_KEY.trim() : jwt}`,
    };
    const url = `${supabaseUrl}/rest/v1/organization_memberships?select=organization_id,role&user_id=eq.${encodeURIComponent(
      userId
    )}&status=eq.active`;
    const memberRes = await fetchImpl(url, {
      method: "GET",
      headers: membershipHeaders,
      cache: "no-store",
    });
    if (memberRes.ok) {
      const rows = (await memberRes.json()) as OrgMembershipRow[];
      if (Array.isArray(rows)) {
        memberships = rows
          .map((row) => ({
            organizationId: typeof row.organization_id === "string" ? row.organization_id.trim() : "",
            role: isRole(typeof row.role === "string" ? row.role : null) ? (row.role as Role) : "viewer",
          }))
          .filter((row) => row.organizationId.length > 0);
      }
    }
  } catch {
    memberships = [];
  }

  const appOrg =
    typeof userData.app_metadata?.organization_id === "string"
      ? userData.app_metadata.organization_id.trim()
      : "";
  const appRole = isRole(
    typeof userData.app_metadata?.role === "string" ? userData.app_metadata.role : null
  )
    ? (userData.app_metadata?.role as Role)
    : "viewer";

  const authorizedOrganizations = Array.from(
    new Set([
      ...memberships.map((m) => m.organizationId),
      ...(appOrg ? [appOrg] : []),
    ])
  );

  const requested = (requestedTenantId ?? "").trim();
  const matchedMembership = requested
    ? memberships.find((m) => m.organizationId === requested)
    : memberships[0];

  let selectedOrg: string | undefined;
  let resolvedRole: Role = "viewer";

  if (matchedMembership) {
    selectedOrg = matchedMembership.organizationId;
    resolvedRole = matchedMembership.role;
  } else if (requested && authorizedOrganizations.includes(requested)) {
    selectedOrg = requested;
    resolvedRole = appRole;
  } else if (authorizedOrganizations.length > 0) {
    selectedOrg = authorizedOrganizations[0];
    resolvedRole = memberships[0]?.role ?? appRole;
  }

  return {
    id: principalId,
    role: resolvedRole,
    ...(selectedOrg ? { organizationId: selectedOrg } : {}),
    ...(authorizedOrganizations.length > 0 ? { authorizedOrganizations } : {}),
  };
}

/**
 * Derive the acting principal from a verified session cookie or Supabase Auth JWT.
 *
 * Returns an anonymous viewer (`id: ""`) when no valid session or JWT exists.
 */
export async function principalFromRequest(
  reader: PrincipalReader,
  options: PrincipalResolutionOptions = {}
): Promise<Principal> {
  const token = readCookie(reader.header("cookie"), SESSION_COOKIE);
  const session = await verifySessionToken(token);
  if (session) {
    return session;
  }

  const jwt = extractSupabaseJwtFromReader(reader);
  if (jwt) {
    const requestedTenantId =
      options.requestedTenantId ?? reader.header("x-tenant-id") ?? undefined;
    const verifier = options.verifySupabaseJwt ?? verifySupabaseAuthJwt;
    const verified = await verifier(jwt, requestedTenantId);
    if (verified && verified.id.trim().length > 0) {
      return {
        id: verified.id,
        role: verified.role,
        ...(verified.organizationId ? { organizationId: verified.organizationId } : {}),
      };
    }
  }

  if (devAuthEnabled()) {
    return devPrincipal(reader);
  }

  return { id: "", role: "viewer" };
}

/** True when the principal came from a verified session or JWT (or local dev auth). */
export function isAuthenticatedPrincipal(principal: Principal): boolean {
  return principal.id.trim().length > 0;
}

/**
 * Single source of truth for tenant (`tenant_id`) authorization.
 * Rejects unauthenticated callers (401), principals missing an organizationId (403),
 * and requests attempting to cross into an unauthorized tenant_id (403).
 */
export function resolveAuthorizedTenant(
  principal: Principal,
  requestedTenantId?: string | null
): TenantAuthorizationResult {
  if (!isAuthenticatedPrincipal(principal)) {
    return { ok: false, status: 401, error: "Authentication required." };
  }

  const authorizedOrg = (principal.organizationId ?? "").trim();
  if (!authorizedOrg) {
    return {
      ok: false,
      status: 403,
      error: "Principal does not belong to an authorized organization.",
    };
  }

  const requested = (requestedTenantId ?? "").trim();
  if (requested && requested !== authorizedOrg) {
    return {
      ok: false,
      status: 403,
      error: "Requested tenant_id does not match the caller's authorized organization.",
    };
  }

  return { ok: true, status: 200, tenantId: authorizedOrg };
}
