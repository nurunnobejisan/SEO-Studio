import { NextRequest, NextResponse } from "next/server";
import { operatorRequestContext, propertyIdFrom } from "@/lib/operator/route-scope";
import { OperatorStateError } from "@/lib/operator/state";

export const dynamic = "force-dynamic";

/**
 * POST /api/operator/schedules
 * Body: { propertyId, targetUrl, cron, preset?, enabled, autopilotPolicy? }
 * Autopilot defaults to `{ enabled: false, maxRisk: "low" }`; opt-in is explicit.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const result = await operatorRequestContext(req, propertyIdFrom(body.propertyId));
  if ("status" in result) {
    return NextResponse.json(
      { error: result.status === 401 ? "Unauthorized" : "property not found" },
      { status: result.status },
    );
  }
  try {
    const schedule = await result.context.reader.configureSchedule({
      scheduleId: typeof body.scheduleId === "string" ? body.scheduleId : undefined,
      targetUrl: typeof body.targetUrl === "string" ? body.targetUrl : "",
      cron: typeof body.cron === "string" ? body.cron : "",
      preset: typeof body.preset === "string" ? body.preset : undefined,
      enabled: body.enabled === true,
      autopilotPolicy:
        body.autopilotPolicy && typeof body.autopilotPolicy === "object"
          ? {
              enabled: body.autopilotPolicy.enabled === true,
              maxRisk: String(body.autopilotPolicy.maxRisk ?? "low"),
            }
          : undefined,
    });
    return NextResponse.json({ success: true, schedule });
  } catch (error) {
    if (error instanceof OperatorStateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
