/**
 * Per-property training consent API (v3 WP8).
 *
 * GET  /api/training-consent → current decisions (property ids + status only)
 * POST /api/training-consent → record an explicit human grant or revocation
 *
 * Only an authenticated non-viewer principal can change a decision. No caller
 * supplied `updatedBy`: the acting principal from the verified session is used.
 */

import { NextResponse, type NextRequest } from "next/server";
import { isAuthenticatedPrincipal, principalFromRequest } from "@/lib/platform/auth";
import { TrainingConsentError } from "@/core/training/consent";
import { listTrainingConsents, setTrainingConsent } from "@/lib/training/consent-store";

export const dynamic = "force-dynamic";

interface ConsentBody {
  propertyId?: unknown;
  trainingConsent?: unknown;
}

async function requireActor(req: NextRequest): Promise<string | null> {
  const principal = await principalFromRequest({ header: (name) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal) || principal.role === "viewer" || !principal.id.trim()) {
    return null;
  }
  return principal.id;
}

export async function GET(req: NextRequest) {
  if (!(await requireActor(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({
      success: true,
      defaultTrainingConsent: false,
      records: await listTrainingConsents(),
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const actor = await requireActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as ConsentBody;
  try {
    const records = await setTrainingConsent({
      propertyId: body.propertyId,
      trainingConsent: body.trainingConsent,
      updatedBy: actor,
    });
    return NextResponse.json({ success: true, records });
  } catch (err) {
    if (err instanceof TrainingConsentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
