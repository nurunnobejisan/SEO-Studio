import { NextRequest, NextResponse } from "next/server";
import { buildOperatorDigest, composeDigest } from "@/lib/operator/digest";
import { readDigestPreferences, writeDigestPreferences } from "@/lib/operator/digest-store";
import { operatorRequestContext, propertyIdFrom } from "@/lib/operator/route-scope";

export const dynamic = "force-dynamic";

function authOrNotFound(status: 401 | 404, what: string) {
  return NextResponse.json(
    { error: status === 401 ? "Unauthorized" : `${what} not found` },
    { status },
  );
}

/**
 * GET /api/operator/digest?propertyId=<uuid>
 * Returns the tenant-scoped digest preview and compose links. Nothing is sent.
 */
export async function GET(req: NextRequest) {
  const propertyId = req.nextUrl.searchParams.get("propertyId") ?? "";
  const result = await operatorRequestContext(req, propertyId);
  if ("status" in result) return authOrNotFound(result.status, "property");
  try {
    const { scope, reader } = result.context;
    const [preferences, state] = await Promise.all([
      readDigestPreferences({ client: result.context.client, ...scope }),
      reader.state(),
    ]);
    const digest = buildOperatorDigest(state, scope.propertyId);
    return NextResponse.json({
      success: true,
      scope,
      preferences,
      digest,
      compose: composeDigest(digest, preferences.recipients),
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

/** POST /api/operator/digest — save per-property digest preferences. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const result = await operatorRequestContext(req, propertyIdFrom(body.propertyId));
  if ("status" in result) return authOrNotFound(result.status, "property");
  try {
    const { scope, client } = result.context;
    const preferences = await writeDigestPreferences(
      { client, ...scope },
      { enabled: body.enabled === true, recipients: body.recipients },
    );
    return NextResponse.json({ success: true, preferences });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 400 });
  }
}
