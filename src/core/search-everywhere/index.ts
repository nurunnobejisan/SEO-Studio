import { runFullWebsiteAudit } from "@/core/full-audit";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types";
import { validateTargetUrl } from "@/core/crawler/url";
import { assertEgressAllowed, readTextCapped, safeFetch as egressFetch } from "@/lib/security/egress";
import { normalizeUrlInput } from "@/tasks/_shared/crawl-context";
import { buildSearchEverywhereReport } from "./evaluator";
import type { SearchEverywhereReport } from "./types";

export * from "./types";
export * from "./evaluator";

export interface RunSearchEverywhereOptions {
  targetUrl: string;
  includeGsc?: boolean;
  htmlOverride?: string;
  auditReportOverride?: FullWebsiteAuditReport;
}

async function fetchHtmlForDomSignals(url: string): Promise<string> {
  try {
    await assertEgressAllowed(url);
    const { response } = await egressFetch(url, {
      headers: {
        "User-Agent": "SEO-Studio-SearchEverywhere/3.2 (+https://seo-studio-one.vercel.app)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return "";
    return await readTextCapped(response, 1_500_000);
  } catch {
    return "";
  }
}

/**
 * Runs a complete universal Search Everywhere Ecosystem audit (SEO, AEO, GEO, AIO, SXO)
 * strictly from a website URL across any vertical.
 */
export async function runSearchEverywhereAudit(
  opts: RunSearchEverywhereOptions,
): Promise<SearchEverywhereReport> {
  const started = Date.now();
  const normalized = validateTargetUrl(normalizeUrlInput(opts.targetUrl));

  const [report, html] = await Promise.all([
    opts.auditReportOverride
      ? Promise.resolve(opts.auditReportOverride)
      : runFullWebsiteAudit({
          targetUrl: normalized,
          maxPages: 25,
          includeGsc: opts.includeGsc ?? false,
          includeGeo: true,
        }),
    opts.htmlOverride !== undefined
      ? Promise.resolve(opts.htmlOverride)
      : fetchHtmlForDomSignals(normalized),
  ]);

  return buildSearchEverywhereReport({
    report,
    html,
    durationMs: Date.now() - started,
  });
}
