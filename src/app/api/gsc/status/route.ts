import { NextResponse } from "next/server";
import { checkGscStatus } from "@/core/gsc/status";
import { requireOperator } from "@/lib/security/operator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Diagnose Search Console credentials/permissions (operator only). */
export async function GET(req: Request) {
  const auth = await requireOperator(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message, code: auth.code }, { status: auth.status });
  }

  const siteUrl = new URL(req.url).searchParams.get("siteUrl") || undefined;
  const status = await checkGscStatus(siteUrl);
  return NextResponse.json(status);
}
