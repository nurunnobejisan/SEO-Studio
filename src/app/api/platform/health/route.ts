import { NextResponse } from "next/server";
import { publicHealth } from "@/lib/platform/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public read-only health probe. No auth, no secrets, no client data.
 * The global middleware still rate-limits it and applies security headers.
 */
export function GET() {
  return NextResponse.json(publicHealth(), {
    headers: { "Cache-Control": "no-store" },
  });
}
