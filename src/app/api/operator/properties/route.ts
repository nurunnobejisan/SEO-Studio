import { NextRequest, NextResponse } from "next/server";
import { isAuthenticatedPrincipal, principalFromRequest } from "@/lib/platform/auth";
import { operatorClient } from "@/lib/operator/scope";

export const dynamic = "force-dynamic";

/**
 * GET /api/operator/properties
 * Lists only properties whose client is one of the principal's `client_members`
 * organizations. No tenant id is accepted from the request; an empty membership
 * yields an empty list, never another tenant's rows.
 */
export async function GET(req: NextRequest) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!principal.organizationId) {
    return NextResponse.json({ success: true, properties: [] });
  }
  try {
    const client = operatorClient();
    const { data: memberships, error: memberError } = await client
      .from("client_members")
      .select("client_id")
      .eq("organization_id", principal.organizationId);
    if (memberError) throw new Error(String(memberError));

    const tenantIds = [...new Set((memberships ?? []).map((row) => String(row.client_id)).filter(Boolean))];
    const properties: Array<{ id: string; name: string; url: string }> = [];
    for (const tenantId of tenantIds) {
      const { data, error } = await client
        .from("properties")
        .select("id, name, url")
        .eq("client_id", tenantId)
        .order("name", { ascending: true });
      if (error) throw new Error(String(error));
      for (const row of data ?? []) {
        properties.push({
          id: String(row.id),
          name: String(row.name ?? ""),
          url: String(row.url ?? ""),
        });
      }
    }
    properties.sort((a, b) => a.name.localeCompare(b.name));
    return NextResponse.json({ success: true, properties });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
