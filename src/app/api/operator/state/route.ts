import { NextRequest, NextResponse } from "next/server";
import { operatorRequestContext } from "@/lib/operator/route-scope";

export const dynamic = "force-dynamic";

/**
 * GET /api/operator/state?propertyId=<uuid>
 * All rows are filtered by the verified tenant + property scope. A foreign
 * tenant sees 404, never an empty-but-distinguishable or partially filled body.
 */
export async function GET(req: NextRequest) {
  const propertyId = req.nextUrl.searchParams.get("propertyId") ?? "";
  const result = await operatorRequestContext(req, propertyId);
  if ("status" in result) {
    return NextResponse.json(
      { error: result.status === 401 ? "Unauthorized" : "property not found" },
      { status: result.status },
    );
  }
  try {
    const state = await result.context.reader.state();
    return NextResponse.json({ success: true, scope: result.context.scope, state });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
