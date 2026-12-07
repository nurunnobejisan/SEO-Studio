import { NextRequest, NextResponse } from "next/server";
import { UrlValidationError } from "@/core/crawler";
import { runSearchEverywhereAudit } from "@/core/search-everywhere";
import { TaskExecutionError } from "@/tasks/keyword-research";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      url?: string;
      targetUrl?: string;
      includeGsc?: boolean;
    };
    const rawUrl = (body.url ?? body.targetUrl ?? "").trim();

    if (!rawUrl) {
      return NextResponse.json(
        { error: "Target website URL is required (e.g. https://example.com)." },
        { status: 400 },
      );
    }

    const report = await runSearchEverywhereAudit({
      targetUrl: rawUrl,
      includeGsc: Boolean(body.includeGsc),
    });

    return NextResponse.json({ success: true, report });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status =
      err instanceof UrlValidationError || err instanceof TaskExecutionError
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
