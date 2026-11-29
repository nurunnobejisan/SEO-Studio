import { NextRequest, NextResponse } from "next/server";
import { isAuthenticatedPrincipal, principalFromRequest } from "@/lib/platform/auth";
import {
  decideOperatorProposal,
  getOperatorDecisionDeps,
  OperatorDecisionError,
} from "@/lib/operator/decision";

export const dynamic = "force-dynamic";

const DECISIONS = new Set(["approved", "rejected", "edited"]);

/**
 * POST /api/operator/approvals/:id/decide
 * Body: { propertyId, decision: approved|rejected|edited, note?, editedDiff? }
 *
 * The property must belong to the principal's organization via client_members;
 * tenant/property are never taken from the URL or trusted as body fields.
 * Reject/edit also appends one raw training triple (WS1 PR 1c).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const propertyId = typeof body.propertyId === "string" ? body.propertyId.trim() : "";
    if (!propertyId) {
      return NextResponse.json({ error: "propertyId is required" }, { status: 400 });
    }
    if (!DECISIONS.has(body.decision)) {
      return NextResponse.json(
        { error: "decision must be approved, rejected or edited" },
        { status: 400 },
      );
    }
    if (body.editedDiff !== undefined && !Array.isArray(body.editedDiff)) {
      return NextResponse.json({ error: "editedDiff must be an array" }, { status: 400 });
    }

    const result = await decideOperatorProposal(getOperatorDecisionDeps(), principal, {
      proposalId: params.id,
      propertyId,
      decision: body.decision,
      note: typeof body.note === "string" ? body.note : undefined,
      editedDiff: body.editedDiff,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof OperatorDecisionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
