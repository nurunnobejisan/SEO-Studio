/**
 * Signed operator tick (WS1 PR 1b).
 *
 *   POST|GET /api/operator/tick
 *   Authorization: Bearer <CRON_SECRET>
 *   Body (optional): { "batchId": "...", "limit": 10 }
 *
 * Vercel Cron invokes the path with GET; manual/queue callers may POST. The
 * request body accepts only scheduling knobs — a caller can never select a
 * tenant or property. Those come exclusively from the due-schedule rows read
 * by the cross-tenant system store.
 */

import { NextRequest, NextResponse } from "next/server";
import { bearerToken, cronTokenMatches, runOperatorTick } from "../../../../../healing/operator-tick.ts";
import { getOperatorTickRuntime } from "@/lib/operator/runtime";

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
// Vercel Cron uses GET; it still carries the signed Authorization header.
export const GET = handle;
