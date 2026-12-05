import { NextResponse } from "next/server";
import { PUBLIC_AUDIT_HEADER, isPublicAuditModeEnabled } from "@/lib/security/operator";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { resolveTaskRunner } from "@/tasks/registry";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request, context: { params: { taskId: string } }) {
  const { taskId } = context.params;
  const { config, runner } = resolveTaskRunner(taskId);

  if (!runner) {
    // Unknown ids 404; registered configs without a runner report their phase.
    if (!config) {
      return NextResponse.json({ error: `Unknown taskId: ${taskId}` }, { status: 404 });
    }
    return NextResponse.json(
      {
        error: `Task "${config.name}" (${config.id}) is scheduled for Phase ${config.phase} and is not yet implemented.`,
        taskId: config.id,
        phase: config.phase,
        status: config.status,
      },
      { status: 501 },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const publicAudit =
    isPublicAuditModeEnabled() && req.headers.get(PUBLIC_AUDIT_HEADER) === "1";
  // Public mode only allows deterministic crawl + full audit. Everything else
  // (model-backed rewrites, CMS, Drive, exports) remains operator-only.
  if (publicAudit) {
    return NextResponse.json(
      {
        error: {
          code: "unauthorized",
          message: "Sign in as operator to run this task in public audit mode.",
        },
      },
      { status: 401 },
    );
  }
  const body = rawBody;
  try {
    const result = await runner(body);
    return NextResponse.json({
      runId: result.runId,
      taskId: result.taskId,
      status: result.status,
      outputUrl: result.outputUrl,
      flags: result.flags,
      retries: result.retries,
      data: result.output,
    });
  } catch (e) {
    if (e instanceof TaskExecutionError) {
      return NextResponse.json({ error: e.message, ...(e.details ?? {}) }, { status: e.statusCode });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

