import { getCrawlPages, type CrawlRunRecord } from "@/core/crawler";
import type { TaskRunFlag } from "@/core/runs";

export interface CrawledPageSummary {
  url: string;
  statusCode: number;
  title: string;
  titleLength: number;
  h1Count: number;
  wordCount: number;
  issues: string[];
}

export interface SiteCrawlOutput {
  crawlRunId: string;
  taskRunId: string | null;
  status: CrawlRunRecord["status"];
  progress: {
    crawled: number;
    discovered: number;
  };
  /** The crawl store is the source of truth, including blocked/error pages. */
  pages: CrawledPageSummary[];
  siteSummary: CrawlRunRecord["siteSummary"];
  flags: TaskRunFlag[];
}

export async function renderSiteCrawlOutput(
  run: CrawlRunRecord,
  flags: TaskRunFlag[],
): Promise<SiteCrawlOutput> {
  const stored = await getCrawlPages(run.id);
  const pages = stored.slice(0, run.maxPages).map((p) => {
    const issues = p.issues.map((issue) => issue.message);
    if (p.statusCode >= 400) issues.unshift(`Blocked by site (HTTP ${p.statusCode})`);
    return {
      url: p.url,
      statusCode: p.statusCode,
      title: p.title ?? "",
      titleLength: (p.title ?? "").length,
      h1Count: p.h1H6.filter((h) => h.level === 1).length,
      wordCount: p.wordCount,
      issues,
    };
  });
  return {
    crawlRunId: run.id,
    taskRunId: run.taskRunId,
    status: run.status,
    progress: {
      crawled: run.pagesCrawled,
      discovered: run.pagesDiscovered,
    },
    pages,
    siteSummary: run.siteSummary,
    flags,
  };
}

