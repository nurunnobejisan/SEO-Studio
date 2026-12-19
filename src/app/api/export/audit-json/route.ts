import { NextResponse } from "next/server";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rawUrl = new URL(req.url).searchParams.get("url") ?? "";
  const validation = validatePublicAuditUrl(rawUrl);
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
    const crawl = (await crawlRes.json()) as Record<string, unknown>;

    return NextResponse.json(
      {
        schemaVersion: "5.0.0",
        provenance: "measured",
        exportedAt: new Date().toISOString(),
        targetUrl: validation.normalizedUrl,
        data: crawl,
      },
      {
        headers: {
          "Content-Disposition": `attachment; filename="${validation.hostname}-audit-feed.json"`,
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Export failed" },
      { status: 502 }
    );
  }
}
