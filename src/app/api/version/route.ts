import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const FALLBACK_BUILT_AT = new Date().toISOString();

export async function GET() {
  return NextResponse.json({
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    builtAt: process.env.BUILD_TIMESTAMP ?? FALLBACK_BUILT_AT,
  });
}
