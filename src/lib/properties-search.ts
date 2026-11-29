import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import demoPropertiesData from "@/data/demo-properties.json";
import { cleanTrainedProperties } from "@/data/property-hygiene";
import {
  extractSupabaseJwtFromReader,
  isAuthenticatedPrincipal,
  principalFromRequest,
  resolveAuthorizedTenant,
  type PrincipalResolutionOptions,
} from "@/lib/platform/auth";
import { searchPropertiesForTenant } from "@/core/property";

export interface PropertySummary {
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
  category?: string;
}

// Defensive cleaning on fictional demo fixtures (empty URLs/stubs excluded).
const DEMO_PROPERTIES = cleanTrainedProperties(demoPropertiesData as PropertySummary[]);

export interface PropertySearchDeps extends PrincipalResolutionOptions {
  db?: SupabaseClient;
}

export async function handlePropertySearchGet(
  req: NextRequest | Request,
  deps: PropertySearchDeps = {}
): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") ?? "").trim().toLowerCase();
  const requestedTenantId = searchParams.get("tenantId")?.trim() || null;
  const limitParam = Number(searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(limitParam) ? Math.min(50, Math.max(1, limitParam)) : 20;

  const reader = { header: (name: string) => req.headers.get(name) };
  const hasExplicitBearer =
    Boolean(req.headers.get("authorization")?.trim()) ||
    Boolean(extractSupabaseJwtFromReader(reader));

  const principal = await principalFromRequest(reader, {
    requestedTenantId: requestedTenantId ?? deps.requestedTenantId,
    verifySupabaseJwt: deps.verifySupabaseJwt,
  });

  // Fail closed when invalid explicit credentials are presented or caller requests a tenant while anonymous.
  if (!isAuthenticatedPrincipal(principal) && (requestedTenantId || hasExplicitBearer)) {
    return NextResponse.json(
      { error: "Authentication required for tenant-scoped property search." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (isAuthenticatedPrincipal(principal)) {
    const tenantAuth = resolveAuthorizedTenant(principal, requestedTenantId);
    if (!tenantAuth.ok || !tenantAuth.tenantId) {
      return NextResponse.json(
        { error: tenantAuth.error ?? "Forbidden for requested tenant." },
        { status: tenantAuth.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await searchPropertiesForTenant({
      tenantId: tenantAuth.tenantId,
      query,
      limit,
      db: deps.db,
    });

    return NextResponse.json(
      {
        source: "tenant",
        tenantId: tenantAuth.tenantId,
        total: result.total,
        matches: result.matches,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const matches = query
    ? DEMO_PROPERTIES.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.brand.toLowerCase().includes(query) ||
          p.city.toLowerCase().includes(query) ||
          p.state.toLowerCase().includes(query) ||
          (p.category ?? "").toLowerCase().includes(query)
      )
    : DEMO_PROPERTIES;

  return NextResponse.json(
    {
      source: "demo",
      total: DEMO_PROPERTIES.length,
      matches: matches.slice(0, limit).map((p) => ({
        name: p.name,
        brand: p.brand,
        city: p.city,
        state: p.state,
        url: p.url,
        category: p.category ?? "",
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
