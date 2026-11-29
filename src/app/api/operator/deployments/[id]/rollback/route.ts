import { NextRequest, NextResponse } from "next/server";
import { operatorRequestContext, propertyIdFrom } from "@/lib/operator/route-scope";
import { restoreSnapshot } from "@/lib/operator/rollback";
import { OperatorStateError } from "@/lib/operator/state";

export const dynamic = "force-dynamic";

/**
 * POST /api/operator/deployments/:id/rollback
 * Body: { propertyId }. Restores the exact stored snapshot through the property's
 * CMS connector, then records the rollback and an audit event. Repeat calls are
 * idempotent and do not restore twice.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const body = await req.json().catch(() => ({}));
  const result = await operatorRequestContext(req, propertyIdFrom(body.propertyId));
  if ("status" in result) {
    return NextResponse.json(
      { error: result.status === 401 ? "Unauthorized" : "deployment not found" },
      { status: result.status },
    );
  }
  try {
    const outcome = await result.context.reader.rollbackDeployment({
      deploymentId: params.id,
      restore: restoreSnapshot,
      actor: result.context.principal.id,
    });
    return NextResponse.json({ success: true, rollback: outcome });
  } catch (error) {
    if (error instanceof OperatorStateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
