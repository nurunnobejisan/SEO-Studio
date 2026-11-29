/**
 * Operator-only adapter metrics (v2 WP6 follow-up, D-045).
 * Returns aggregate failure rates and latency percentiles — never prompts or outputs.
 */

import { NextResponse } from "next/server";
import { getAdapterBreakerState } from "@/core/ai/circuit-breaker";
import { summarizeAdapterMetrics } from "@/core/ai/metrics-summary";
import { readAdapterMetrics } from "@/lib/ai/metrics-store";
import { requireOperator } from "@/lib/security/operator";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const auth = await requireOperator(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message, code: auth.code }, { status: 401 });
  }
  try {
    const rows = await readAdapterMetrics(2000);
    return NextResponse.json({
      rowsRead: rows.length,
      summary: summarizeAdapterMetrics(rows),
      // Breaker state is whitelisted metadata: never prompts or outputs.
      breaker: getAdapterBreakerState(),
    });
  } catch {
    return NextResponse.json({ error: "metrics unavailable" }, { status: 503 });
  }
}
