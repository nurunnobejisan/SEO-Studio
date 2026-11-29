import { NextResponse } from "next/server";
import { listLatestTaskRunsSummary } from "@/core/runs";
import { storageErrorResponse } from "@/lib/api/storage-errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const runs = await listLatestTaskRunsSummary();
    return NextResponse.json({ runs });
  } catch (e) {
    return storageErrorResponse(e) ?? NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
