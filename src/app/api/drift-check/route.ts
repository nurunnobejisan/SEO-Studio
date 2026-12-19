import { NextResponse } from "next/server";
import { collectPsiCrux } from "@/core/collectors/psi-crux";
import { pullGscTopQueries } from "@/core/collectors/gsc-sync";
import { dispatchRegressionAlert } from "@/core/notifications/dispatcher";
import { syncSnapshotToSupabase } from "@/core/storage/sync-engine";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    url?: string;
    previousScore?: number;
  } | null;

  const validation = validatePublicAuditUrl(body?.url ?? "");
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.reason }, { status: 400 });
  }

  try {
    const origin = new URL(req.url).origin;
    const crawlRes = await fetch(`${origin}/api/studio-crawl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: validation.normalizedUrl }),
      signal: AbortSignal.timeout(12000),
    });
    const crawl = (await crawlRes.json()) as {
      ok?: boolean;
      httpStatus?: number;
      parsed?: { title?: string; description?: string; headings?: Array<{ level: number }> };
      schemaSummary?: { blockCount?: number };
      linkSummary?: { brokenCount?: number };
    };

    let currentScore = 0;
    if (crawl.ok) currentScore += 30;
    if (crawl.parsed?.title) currentScore += 20;
    if (crawl.parsed?.description) currentScore += 20;
    if ((crawl.parsed?.headings ?? []).some((h) => h.level === 1)) currentScore += 15;
    if ((crawl.schemaSummary?.blockCount ?? 0) > 0) currentScore += 15;

    const prev = typeof body?.previousScore === "number" ? body.previousScore : null;
    const delta = prev !== null ? currentScore - prev : null;
    const alertTriggered = delta !== null && delta <= -10;

    if (alertTriggered) {
      await dispatchRegressionAlert({
        domain: validation.hostname,
        eventType: "score_drop",
        summary: `Score dropped from ${prev} to ${currentScore}`,
        previousScore: prev ?? undefined,
        currentScore,
        detectedAt: new Date().toISOString(),
      });
    }

    void collectPsiCrux;
    void pullGscTopQueries;
    void syncSnapshotToSupabase;

    return NextResponse.json({
      ok: true,
      url: validation.normalizedUrl,
      httpStatus: crawl.httpStatus ?? 0,
      currentScore,
      previousScore: prev,
      delta,
      alertTriggered,
      brokenLinks: crawl.linkSummary?.brokenCount ?? 0,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Drift check failed" },
      { status: 502 }
    );
  }
}
