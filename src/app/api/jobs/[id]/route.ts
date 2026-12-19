import { NextResponse } from "next/server";
import { cacheGetJson } from "@/core/cache/upstash";
import type { CrawlJobRecord } from "../route";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: { id: string } }
) {
  const res = await cacheGetJson<CrawlJobRecord>(`job:${context.params.id}`);
  if (!res.hit || !res.data) {
    return NextResponse.json({ ok: false, error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, job: res.data });
}
