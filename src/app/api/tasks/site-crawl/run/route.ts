import { NextResponse } from "next/server";
import { PUBLIC_AUDIT_HEADER, isPublicAuditModeEnabled } from "@/lib/security/operator";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { runSiteCrawlTask } from "@/tasks/site-crawl";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Starts a new Site Crawl or advances the next batch for an existing `crawlRunId`.
 */
export async function POST(req: Request) {
  const rawBody = await req.json().catch(() => null);
  // Anonymous crawls are deterministic and bounded. This marker is written by
  // middleware, never trusted from the request itself.
  const publicAudit =
    isPublicAuditModeEnabled() && req.headers.get(PUBLIC_AUDIT_HEADER) === "1";
  const body = publicAudit && rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
    ? {
        ...rawBody,
        maxPages: Math.min(25, Math.max(1, Number(rawBody.maxPages) || 25)),
        crawlDepth: Math.min(3, Math.max(1, Number(rawBody.crawlDepth) || 3)),
        batchSize: Math.min(25, Math.max(1, Number(rawBody.batchSize) || 10)),
      }
    : rawBody;
  try {
    const result = await runSiteCrawlTask(body);
    return NextResponse.json({
      runId: result.runId,
      taskId: result.taskId,
      status: result.status,
      outputUrl: result.outputUrl,
      flags: result.flags,
      data: result.output,
    });
  } catch (e) {
    if (e instanceof TaskExecutionError) {
      return NextResponse.json({ error: e.message, ...(e.details ?? {}) }, { status: e.statusCode });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

