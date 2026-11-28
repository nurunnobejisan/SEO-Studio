import { NextResponse } from "next/server";
import { listTaskRuns } from "@/core/runs";
import { getTaskConfig } from "@/tasks/tasks.config";
import { storageErrorResponse } from "@/lib/api/storage-errors";

export const runtime = "nodejs";

export async function GET(req: Request, context: { params: { taskId: string } }) {
  const { taskId } = context.params;
  const config = getTaskConfig(taskId);
  if (!config) {
    return NextResponse.json({ error: `Unknown taskId: ${taskId}` }, { status: 404 });
  }

  try {
    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId") || undefined;
    const runs = await listTaskRuns(taskId, propertyId);

    return NextResponse.json({
      taskId: config.id,
      runs,
    });
  } catch (e) {
    return storageErrorResponse(e) ?? NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
