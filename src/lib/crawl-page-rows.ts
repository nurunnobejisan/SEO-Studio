import type { PageHeadingAudit } from "@/core/heading-audit/types";
import type { CrawledPageSummary } from "@/tasks/site-crawl/render";

export interface CrawledPageRow {
  url: string;
  statusCode: number;
  title: string;
  titleLength: number;
  h1Count: number;
  words: number;
  loadTimeMs: number | null;
  issuesCount: number;
  issues: string[];
  headingsSummary?: string;
}

/** Treat `https://x/` and `https://x` as the same URL when joining datasets. */
function urlKey(raw: string): string {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname.replace(/\/$/, "")}`.toLowerCase();
  } catch {
    return raw.trim().replace(/\/$/, "").toLowerCase();
  }
}

/**
 * The crawl store is the source of truth for /audit/pages: it contains every
 * discovered URL, including pages that returned 403/500. The heading audit is
 * only an enrichment — it cannot add or remove rows, because its `pages` array
 * is empty when the crawler is blocked.
 */
export function buildCrawledPageRows(
  crawlPages: CrawledPageSummary[],
  headingPages: PageHeadingAudit[] = [],
): CrawledPageRow[] {
  const headingsByUrl = new Map<string, PageHeadingAudit>();
  for (const page of headingPages) {
    headingsByUrl.set(urlKey(page.pageUrl), page);
  }

  return crawlPages.map((page) => {
    const heading = headingsByUrl.get(urlKey(page.url));
    const issues = [...page.issues];
    if (heading) {
      for (const issue of heading.issues) {
        if (!issues.includes(issue)) issues.push(issue);
      }
    }
    const headingWords = heading
      ? heading.headings.reduce(
          (sum, h) => sum + h.originalText.split(/\s+/).filter(Boolean).length,
          0,
        )
      : 0;
    return {
      url: page.url,
      statusCode: page.statusCode,
      title: page.title || heading?.pageTitle || "—",
      titleLength: page.titleLength || (heading?.pageTitle ?? "").length,
      h1Count: heading?.h1Count ?? page.h1Count,
      words: heading ? headingWords : page.wordCount,
      loadTimeMs: null,
      issuesCount: issues.length,
      issues,
      headingsSummary: heading?.recommendationSummary,
    };
  });
}
