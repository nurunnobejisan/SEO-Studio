/**
 * Operator-only "Fix outcomes" report (v3 WP1).
 *
 * Every row is labelled estimated/unavailable; an effect is shown only when at
 * least 20 complete, control-adjusted measured changes exist for that
 * kind/provider/adapter bucket. Nothing here is traffic-measured impact.
 */

import { NextResponse, type NextRequest } from "next/server";
import { buildFixOutcomeView } from "@/core/outcomes/fix-chain";
import { readChanges, readOutcomes } from "@/core/outcomes/store";
import { requireOperator } from "@/lib/security/operator";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireOperator(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message }, { status: auth.status });
  }
  try {
    const [changes, outcomes] = await Promise.all([readChanges(), readOutcomes()]);
    return NextResponse.json({
      success: true,
      report: buildFixOutcomeView(changes, outcomes),
      counts: { changes: changes.length, outcomes: outcomes.length },
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
