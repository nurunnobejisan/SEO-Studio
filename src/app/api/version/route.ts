import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const FALLBACK_BUILT_AT = new Date().toISOString();

export async function GET() {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA ?? "local";
  const ref =
    process.env.VERCEL_GIT_COMMIT_REF ?? process.env.GITHUB_REF_NAME ?? "local";
  const builtAt = process.env.BUILD_TIMESTAMP ?? FALLBACK_BUILT_AT;

  return NextResponse.json(
    {
      commit,
      ref,
      builtAt,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
