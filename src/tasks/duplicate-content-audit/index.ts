import { generateClaudeTextWithSource, isClaudeConfigured } from "@/core/claude";
import {
  getCrawlPages,
  getCrawlRun,
  getLatestCrawlRunForProperty,
  listCrawlRuns,
  type CrawlRunRecord,
  type fetchPageWithRedirects,
} from "@/core/crawler";
import { runTaskPipeline, type PipelineResult } from "@/core/pipeline";
import { getPropertyProfile, upsertPropertyProfile } from "@/core/property";
import type { TaskRunFlag } from "@/core/runs";
import {
  inferPropertyFromUrl,
  normalizeUrlInput,
  type PropertySummary,
} from "@/tasks/_shared/crawl-context";
import { detectWebsiteVertical, type WebsiteVertical } from "@/tasks/_shared/website-vertical";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { startSiteCrawl } from "@/tasks/site-crawl";
import {
  buildDeterministicDuplicateContentRows,
  buildDuplicateContentPrompt,
  detectDeterministicDuplicateClusters,
  parseDuplicateContentDraft,
} from "./prompt";
import { renderDuplicateContentOutput, type DuplicateContentOutput } from "./render";
import {
  duplicateContentAuditInputSchema,
  type DuplicateCluster,
  type DuplicateContentAuditInput,
  type DuplicateContentRowDraft,
  type DuplicateContentSummary,
} from "./schema";
import { validateDuplicateContentRows } from "./validator";

interface DuplicateContentDataBundle {
  property: PropertySummary;
  vertical: WebsiteVertical;
  clusters: DuplicateCluster[];
  summary: DuplicateContentSummary;
  allowedUrls: Set<string>;
  crawlRunId: string;
  crawledUrl: string;
  pagesAnalyzed: number;
  initialFlags: TaskRunFlag[];
}

export interface DuplicateContentDeps {
  callClaude?: (opts: { system: string; prompt: string; maxTokens?: number; taskId?: string }) => Promise<string>;
  fetchPage?: typeof fetchPageWithRedirects;
}

function sameHostname(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  try {
    return (
      new URL(a).hostname.replace(/^www\./i, "").toLowerCase() ===
      new URL(b).hostname.replace(/^www\./i, "").toLowerCase()
    );
  } catch {
    return false;
  }
}

async function resolveOrAutoCrawlDuplicateTarget(
  input: DuplicateContentAuditInput,
  deps: DuplicateContentDeps,
): Promise<{
  propertyId: string | null;
  property: PropertySummary;
  crawlRun: CrawlRunRecord;
}> {
  const normalizedInputUrl = input.url ? normalizeUrlInput(input.url) : undefined;
  let propertyId: string | null = input.propertyId ?? null;
  let property: PropertySummary | null = input.property ?? null;

  if (propertyId && !property) {
    property = await getPropertyProfile(propertyId);
  }
  if (!property && normalizedInputUrl) {
    property = inferPropertyFromUrl(normalizedInputUrl);
  } else if (property && normalizedInputUrl && !property.url) {
    property = { ...property, url: normalizedInputUrl };
  }

  if (!propertyId && property) {
    const upserted = await upsertPropertyProfile({
      ...property,
      allowedLocations: [],
      excludedLocations: [],
    }).catch(() => ({ propertyId: null }));
    propertyId = upserted.propertyId;
  }

  if (!property) {
    throw new TaskExecutionError("Provide a website URL or property profile.", 400);
  }

  const targetUrl = normalizedInputUrl ?? (property.url ? normalizeUrlInput(property.url) : undefined);

  let crawlRun: CrawlRunRecord | null = input.crawlRunId ? await getCrawlRun(input.crawlRunId) : null;

  if (!crawlRun && !input.forceRecrawl) {
    const candidate = propertyId ? await getLatestCrawlRunForProperty(propertyId) : null;
    if (candidate && candidate.status === "completed") {
      if (!targetUrl || sameHostname(candidate.startUrl, targetUrl)) {
        crawlRun = candidate;
      }
    }
    if (!crawlRun && !targetUrl) {
      const allRuns = await listCrawlRuns(propertyId ?? undefined);
      crawlRun = allRuns.find((r) => r.status === "completed") ?? null;
    }
    if (!crawlRun && targetUrl) {
      const allRuns = await listCrawlRuns(propertyId ?? undefined);
      crawlRun =
        allRuns.find((r) => r.status === "completed" && sameHostname(r.startUrl, targetUrl)) ?? null;
    }
  }

  // Auto-crawl directly from URL if no completed crawl exists (or forceRecrawl was requested).
  if (!crawlRun) {
    if (!targetUrl) {
      throw new TaskExecutionError(
        "No completed Site Crawl run found and no website URL was provided to auto-crawl.",
        400,
      );
    }
    crawlRun = await startSiteCrawl(
      {
        ...(propertyId ? { propertyId } : {}),
        property: {
          name: property.name,
          brand: property.brand,
          city: property.city,
          state: property.state,
          url: targetUrl,
          notes: property.notes ?? "",
          petFriendly: false,
          attractions: [],
          rationaleStyle: "arrive",
          templateDocUrl: "",
          allowedLocations: [],
          excludedLocations: [],
        },
        url: targetUrl,
        maxPages: input.maxPages ?? 25,
        crawlDepth: 3,
        includePatterns: [],
        excludePatterns: [],
        batchSize: 10,
        runAllBatches: true,
      },
      deps.fetchPage ? { fetchPage: deps.fetchPage } : {},
    );
  }

  return { propertyId, property, crawlRun };
}

export async function runDuplicateContentAuditTask(
  rawInput: unknown,
  deps: DuplicateContentDeps = {},
): Promise<PipelineResult<DuplicateContentOutput>> {
  const parsed = duplicateContentAuditInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }

  const input = parsed.data;
  if (!deps.callClaude && !isClaudeConfigured()) {
    throw new TaskExecutionError("Self-hosted model is not configured.", 503);
  }

  const { propertyId, property, crawlRun } = await resolveOrAutoCrawlDuplicateTarget(input, deps);

  const callClaude = deps.callClaude;

  return runTaskPipeline<
    DuplicateContentAuditInput,
    DuplicateContentDataBundle,
    DuplicateContentRowDraft[],
    DuplicateContentOutput
  >({
    taskId: "duplicate-content-audit",
    propertyId,
    schema: duplicateContentAuditInputSchema,
    rawInput: input,
    maxRetries: 2,
    fetchData: async () => {
      const rawPages = await getCrawlPages(crawlRun.id);
      if (rawPages.length === 0) {
        throw new TaskExecutionError("Site Crawl contains 0 pages.", 400);
      }

      const vertical = detectWebsiteVertical(rawPages, property);
      const { clusters, summary } = detectDeterministicDuplicateClusters(rawPages);
      const allowedUrls = new Set(rawPages.map((p) => p.url));
      const initialFlags: TaskRunFlag[] = [];

      if (clusters.length === 0) {
        initialFlags.push({
          code: "no-duplicate-content",
          message: "No duplicate content, duplicate metadata, or thin pages (<250 words) detected.",
          severity: "warning",
        });
      }

      return {
        property,
        vertical,
        clusters,
        summary,
        allowedUrls,
        crawlRunId: crawlRun.id,
        crawledUrl: crawlRun.startUrl,
        pagesAnalyzed: rawPages.length,
        initialFlags,
      };
    },
    draftWithClaude: async ({ data, feedback }) => {
      if (data.clusters.length === 0) {
        return [];
      }
      const { system, prompt } = buildDuplicateContentPrompt({
        property: data.property,
        clusters: data.clusters,
        summary: data.summary,
        vertical: data.vertical,
        feedback,
      });
      if (callClaude) {
        const text = await callClaude({ system, prompt, maxTokens: 4096, taskId: "duplicate-content-audit" });
        return parseDuplicateContentDraft(text);
      }
      const generated = await generateClaudeTextWithSource({
        system,
        prompt,
        maxTokens: 4096,
        taskId: "duplicate-content-audit",
        ...(propertyId ? { propertyId } : {}),
        ...(data.property.brand ? { brand: data.property.brand } : {}),
      });
      if (generated.source === "deterministic") {
        return buildDeterministicDuplicateContentRows(data.clusters);
      }
      try {
        return parseDuplicateContentDraft(generated.text);
      } catch {
        return buildDeterministicDuplicateContentRows(data.clusters);
      }
    },
    validate: ({ data, draft }) => {
      const outcome = validateDuplicateContentRows({
        draft,
        clusters: data.clusters,
        allowedUrls: data.allowedUrls,
      });
      return {
        ...outcome,
        flags: [...data.initialFlags, ...outcome.flags],
      };
    },
    renderTemplate: async ({ data, draft }) => {
      const output = await renderDuplicateContentOutput({
        property: data.property,
        crawlRunId: data.crawlRunId,
        crawledUrl: data.crawledUrl,
        pagesAnalyzed: data.pagesAnalyzed,
        summary: data.summary,
        clusters: data.clusters,
        rows: draft,
      });
      return { outputUrl: output.spreadsheetUrl, output };
    },
  });
}
