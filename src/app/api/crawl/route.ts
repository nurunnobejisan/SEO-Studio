import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isBlockedSsrfUrl, runBoundedSiteCrawl } from "../../../../services/site-crawler";
import { getLatestRunsForDomain, saveCrawlRun, upsertProperty } from "../../../../services/crawl-store";
import { computeAuditDiff } from "../../../../services/diff-engine";

const CrawlRequestSchema = z.object({
  url: z.string().url(),
  maxUrls: z.number().int().min(1).max(1000).optional(),
  concurrency: z.number().int().min(1).max(10).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CrawlRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid crawl payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { url, maxUrls, concurrency } = parsed.data;
    if (isBlockedSsrfUrl(url)) {
      return NextResponse.json(
        { error: "SSRF_BLOCKED: Target URL resolves to a restricted or non-HTTP(S) address." },
        { status: 400 }
      );
    }

    const domain = new URL(url).hostname.replace(/^www\./, "");
    const property = upsertProperty(domain, {
      crawlConfig: { maxUrls: maxUrls ?? 250, concurrency: concurrency ?? 4 },
    });

    const previous = getLatestRunsForDomain(domain);
    const prevRun = previous.runs[0];

    const startedAt = new Date().toISOString();
    const result = await runBoundedSiteCrawl(url, { maxUrls, concurrency });

    const diff = prevRun
      ? computeAuditDiff(
          result.runId,
          prevRun.runId,
          result.pages,
          previous.latestPages,
          result.healthScore,
          prevRun.healthScore ?? 0
        )
      : null;

    saveCrawlRun(
      {
        runId: result.runId,
        propertyId: property.id,
        domain,
        status: "completed",
        startedAt,
        completedAt: new Date().toISOString(),
        pagesCrawled: result.pages.length,
        healthScore: result.healthScore,
        graphSummary: result.graph as unknown as Record<string, unknown>,
      },
      result.pages,
      diff
    );

    return NextResponse.json({
      runId: result.runId,
      domain,
      pagesCrawled: result.pages.length,
      healthScore: result.healthScore,
      graph: result.graph,
      diff,
      pages: result.pages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Crawl failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const domain = req.nextUrl.searchParams.get("domain");
  if (!domain) {
    return NextResponse.json({ error: "Missing ?domain= query parameter" }, { status: 400 });
  }
  const data = getLatestRunsForDomain(domain);
  return NextResponse.json(data);
}
