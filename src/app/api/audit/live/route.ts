import { NextResponse } from "next/server";
import { POST as studioCrawlPost } from "@/app/api/studio-crawl/route";

export const dynamic = "force-dynamic";

async function fetchPsi(url: string, strategy: "mobile" | "desktop") {
  const key = process.env.PSI_API_KEY;
  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", url);
  endpoint.searchParams.set("strategy", strategy);
  endpoint.searchParams.append("category", "performance");
  endpoint.searchParams.append("category", "seo");
  if (key) endpoint.searchParams.set("key", key);

  try {
    const res = await fetch(endpoint.toString(), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { available: false, provenance: "unavailable" as const, reason: `HTTP ${res.status}` };
    const data = (await res.json()) as {
      lighthouseResult?: {
        categories?: { performance?: { score?: number }; seo?: { score?: number } };
        audits?: Record<string, { displayValue?: string }>;
      };
    };
    const cats = data.lighthouseResult?.categories;
    const audits = data.lighthouseResult?.audits;
    return {
      available: true,
      provenance: "psi_lighthouse" as const,
      performanceScore: Math.round((cats?.performance?.score ?? 0) * 100),
      seoScore: Math.round((cats?.seo?.score ?? 0) * 100),
      lcp: audits?.["largest-contentful-paint"]?.displayValue ?? "—",
      cls: audits?.["cumulative-layout-shift"]?.displayValue ?? "—",
      fcp: audits?.["first-contentful-paint"]?.displayValue ?? "—",
      ttfb: audits?.["server-response-time"]?.displayValue ?? "—",
    };
  } catch (err) {
    return {
      available: false,
      provenance: "unavailable" as const,
      reason: err instanceof Error ? err.message : "PSI request failed",
    };
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { url?: string; includePsi?: boolean };
    if (!body?.url) {
      return NextResponse.json({ error: "Missing url" }, { status: 400 });
    }
    const crawlReq = new Request(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: body.url }),
    });
    const crawlRes = await studioCrawlPost(crawlReq);
    const crawlData = (await crawlRes.json()) as Record<string, unknown>;
    if (!crawlRes.ok) {
      return NextResponse.json(crawlData, { status: crawlRes.status });
    }

    const psi = body.includePsi
      ? {
          mobile: await fetchPsi(body.url, "mobile"),
          desktop: await fetchPsi(body.url, "desktop"),
        }
      : null;

    return NextResponse.json({
      ...crawlData,
      psi,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Live audit failed" },
      { status: 500 }
    );
  }
}
