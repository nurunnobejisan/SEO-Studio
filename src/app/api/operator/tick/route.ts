/**
 * Signed operator tick (WS1 PR 1b).
 *
 *   POST|GET /api/operator/tick
 *   Authorization: Bearer <CRON_SECRET>
 *   Body (optional): { "batchId": "...", "limit": 10 }
 *
 * Vercel Cron sends a GET with the Authorization header; manual/queue callers
 * may POST. The request body can never carry tenant_id or property_id — those
 * come only from the due-schedule rows read by the system store.
 */

import { NextRequest, NextResponse } from "next/server";
import { getOperatorTickRuntime } from "@/lib/operator/runtime";
import { bearerToken, cronTokenMatches, runOperatorTick } from "@/lib/operator/tick";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TickBody {
  batchId?: unknown;
  limit?: unknown;
}

function error(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return error(503, "misconfigured", "CRON_SECRET is not set");
  }
  if (!cronTokenMatches(bearerToken(req.headers.get("authorization")), secret)) {
    return error(401, "unauthorized", "invalid cron token");
  }

  let body: TickBody = {};
  const text = await req.text();
  if (text) {
    try {
      body = JSON.parse(text) as TickBody;
    } catch {
      return error(400, "bad_request", "invalid JSON body");
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return error(400, "bad_request", "body must be an object");
    }
  }

  // Only scheduling knobs are accepted. There is deliberately no way for a
  // caller to select a tenant or property.
  const options: { batchId?: string; limit?: number } = {};
  if (typeof body.batchId === "string" && body.batchId.length > 0 && body.batchId.length <= 128) {
    options.batchId = body.batchId;
  }
  if (Number.isInteger(body.limit) && (body.limit as number) >= 1 && (body.limit as number) <= 100) {
    options.limit = body.limit as number;
  }

  try {
    const { store, processJob } = getOperatorTickRuntime();
    const summary = await runOperatorTick({ store, processJob }, options);
    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return error(500, "tick_failed", message);
  }
}

export const POST = handle;
// Vercel Cron invokes paths with GET; it still carries the signed header.
export const GET = handle;
