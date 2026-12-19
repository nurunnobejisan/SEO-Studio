import { NextResponse } from "next/server";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";

export const dynamic = "force-dynamic";

const CWV_CACHE = new Map<string, { expiresAt: number; data: Record<string, unknown> }>();
const TTL_MS = 5 * 60_000;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawUrl = searchParams.get("url") ?? "";
  const strategy = searchParams.get("strategy") === "desktop" ? "desktop" : "mobile";

  const validation = validatePublicAuditUrl(rawUrl);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.reason }, { status: 400 });
  }

  const key = `${validation.normalizedUrl}::${strategy}`;
  const cached = CWV_CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ...cached.data, cached: true });
  }

  try {
    const psiUrl = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    psiUrl.searchParams.set("url", validation.normalizedUrl);
    psiUrl.searchParams.set("strategy", strategy);
    psiUrl.searchParams.set("category", "performance");
    if (process.env.GOOGLE_PAGESPEED_API_KEY) {
      psiUrl.searchParams.set("key", process.env.GOOGLE_PAGESPEED_API_KEY);
    }

    const res = await fetch(psiUrl.toString(), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: `PageSpeed Insights returned HTTP ${res.status}` },
        { status: res.status === 429 ? 429 : 502 }
      );
    }
    const json = (await res.json()) as {
      lighthouseResult?: {
        categories?: { performance?: { score?: number } };
        audits?: Record<string, { numericValue?: number; displayValue?: string }>;
      };
    };

    const audits = json.lighthouseResult?.audits ?? {};
    const score = Math.round((json.lighthouseResult?.categories?.performance?.score ?? 0) * 100);
    const data = {
      ok: true,
      url: validation.normalizedUrl,
      strategy,
      performanceScore: score,
      lcpMs: Math.round(audits["largest-contentful-paint"]?.numericValue ?? 0),
      cls: Number((audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(3)),
      fcpMs: Math.round(audits["first-contentful-paint"]?.numericValue ?? 0),
      ttfbMs: Math.round(audits["server-response-time"]?.numericValue ?? 0),
      provenance: "measured",
      fetchedAt: new Date().toISOString(),
    };

    CWV_CACHE.set(key, { expiresAt: Date.now() + TTL_MS, data });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "PageSpeed check failed" },
      { status: 502 }
    );
  }
}
