import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/app-version";

export const dynamic = "force-dynamic";

const FALLBACK_BUILT_AT = new Date().toISOString();

export async function GET() {
  return NextResponse.json(
    {
      version: APP_VERSION,
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
      environment: process.env.VERCEL_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "local"),
      builtAt: process.env.BUILD_TIMESTAMP ?? FALLBACK_BUILT_AT,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
