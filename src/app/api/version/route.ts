import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Deployment provenance. On Vercel, `VERCEL_GIT_COMMIT_SHA` / `VERCEL_GIT_COMMIT_REF`
 * are injected per deployment; locally they are absent and we report "local".
 * The AppShell footer renders the short SHA next to "v3.0" so drift between the
 * live deployment and `main` is visible at a glance.
 */
export function GET(): NextResponse {
  return NextResponse.json({
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    ref: process.env.VERCEL_GIT_COMMIT_REF ?? null,
  });
}
