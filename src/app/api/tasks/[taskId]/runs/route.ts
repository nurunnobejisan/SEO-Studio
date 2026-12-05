import { NextResponse } from "next/server";
import { listTaskRuns } from "@/core/runs";
import { resolveTaskRunner } from "@/tasks/registry";

export const runtime = "nodejs";

export async function GET(req: Request, context: { params: { taskId: string } }) {
  const { taskId } = context.params;
  const { config, runner } = resolveTaskRunner(taskId);
  // Helper runners (no TASKS_CONFIG row) can still list their recorded runs.
  if (!config && !runner) {
    return NextResponse.json({ error: `Unknown taskId: ${taskId}` }, { status: 404 });
  }

  const url = new URL(req.url);
  const propertyId = url.searchParams.get("propertyId") || undefined;
  const runs = await listTaskRuns(taskId, propertyId);

  return NextResponse.json({
    taskId: config?.id ?? taskId,
    runs,
  });
}

