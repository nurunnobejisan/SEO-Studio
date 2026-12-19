import { NextResponse } from "next/server";
import { cacheGetJson, cacheSetJson } from "@/core/cache/upstash";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";

export const dynamic = "force-dynamic";

export interface CrawlJobRecord {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  urls: string[];
  completedCount: number;
  createdAt: string;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { urls?: string[] } | null;
  const rawUrls = Array.isArray(body?.urls) ? body.urls.slice(0, 500) : [];
  const validUrls: string[] = [];
  for (const u of rawUrls) {
    const check = validatePublicAuditUrl(u);
    if (check.ok) validUrls.push(check.normalizedUrl);
  }

  if (validUrls.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Provide at least one valid public http(s) URL." },
      { status: 400 }
    );
  }

  const id = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const record: CrawlJobRecord = {
    id,
    status: "queued",
    urls: validUrls,
    completedCount: 0,
    createdAt: new Date().toISOString(),
  };

  await cacheSetJson(`job:${id}`, record, 3600);
  return NextResponse.json({ ok: true, job: record }, { status: 202 });
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ ok: false, error: "Missing job id" }, { status: 400 });
  }
  const res = await cacheGetJson<CrawlJobRecord>(`job:${id}`);
  if (!res.hit || !res.data) {
    return NextResponse.json({ ok: false, error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, job: res.data });
}
