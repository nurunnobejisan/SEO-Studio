/**
 * Open/no-auth session endpoint.
 *
 * Operator token authentication has been removed; all requests operate as
 * the default admin operator without requiring PLATFORM_OPERATOR_TOKEN.
 */

import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/platform/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PRINCIPAL = { id: "operator", role: "admin" } as const;

export async function GET() {
  return NextResponse.json({
    authenticated: true,
    principal: DEFAULT_PRINCIPAL,
    devAuth: false,
    signInConfigured: false,
  });
}

export async function POST() {
  return NextResponse.json({
    authenticated: true,
    principal: DEFAULT_PRINCIPAL,
    signInConfigured: false,
  });
}

export async function DELETE() {
  const response = NextResponse.json({
    authenticated: true,
    principal: DEFAULT_PRINCIPAL,
    signInConfigured: false,
  });
  response.headers.set("Set-Cookie", clearSessionCookie());
  return response;
}