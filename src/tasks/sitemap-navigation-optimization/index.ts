import { generateClaudeTextWithSource, isClaudeConfigured } from "@/core/claude";
import { getCrawlPages, getLatestCrawlRunForProperty, listCrawlRuns } from "@/core/crawler";
import { runTaskPipeline, type PipelineResult } from "@/core/pipeline";
import { extractJsonObject } from "@/tasks/_shared/website-vertical";
import { TaskExecutionError } from "@/tasks/keyword-research";
import {
  buildSitemapNavigationPrompt,
  parseSitemapNavigationDraft,
} from "./prompt";
import {
  renderSitemapNavigationOptimizationOutput,
  type SitemapNavigationOptimizationOutput,
} from "./render";
import {
  sitemapNavigationOptimizationDraftSchema,
  sitemapNavigationOptimizationInputSchema,
  type SitemapNavigationOptimizationDraft,
  type SitemapNavigationOptimizationInput,
} from "./schema";
import { validateSitemapNavigationDraft } from "./validator";

export interface SitemapNavigationOptimizationDeps {
  callClaude?: (opts: { system: string; prompt: string; maxTokens?: number; taskId?: string }) => Promise<string>;
}

function buildDeterministicSitemapDraft(
  input: SitemapNavigationOptimizationInput,
): SitemapNavigationOptimizationDraft {
  const pages = input.crawledPages ?? [];
  const sitemapSet = new Set(input.sitemapXmlUrls ?? []);
  const inboundCounts = new Map<string, number>();

  for (const p of pages) {
    for (const link of p.internalLinks) {
      inboundCounts.set(link, (inboundCounts.get(link) ?? 0) + 1);
    }
  }

  const valid200Pages = pages.filter((p) => p.statusCode === 200);
  const non200InSitemap = pages
    .filter((p) => (p.inSitemap || sitemapSet.has(p.url)) && p.statusCode !== 200)
    .map((p) => p.url);

  const clickDepthAnalysis = pages.slice(0, 50).map((p) => {
    const inlinks = inboundCounts.get(p.url) ?? 0;
    const isHome = (() => {
      try {
        const path = new URL(p.url).pathname;
        return path === "" || path === "/";
      } catch {
        return false;
      }
    })();
    const status =
      !isHome && inlinks === 0
        ? ("orphan" as const)
        : p.depth > 3
          ? ("deep_warning" as const)
          : p.depth <= 1
            ? ("optimal" as const)
            : ("acceptable" as const);
    return {
      url: p.url,
      depth: Math.max(0, p.depth),
      internalInlinksCount: inlinks,
      status,
      recommendation:
        status === "orphan"
          ? "Add contextual internal links from primary navigation or hub pages."
          : status === "deep_warning"
            ? "Surface closer to the homepage (<=3 clicks) via hub or footer links."
            : "Maintain clean internal linking and canonical alignment.",
    };
  });

  const orphanUrlsCount = clickDepthAnalysis.filter((c) => c.status === "orphan").length;
  const generatedEntries = (valid200Pages.length > 0
    ? valid200Pages.map((p) => ({
        loc: p.url,
        changefreq: p.depth === 0 ? ("daily" as const) : ("weekly" as const),
        priority: p.depth === 0 ? 1.0 : Math.max(0.5, Number((0.9 - p.depth * 0.1).toFixed(1))),
        pageType: p.depth === 0 ? "home" : "page",
      }))
    : [
        {
          loc: input.property.url,
          changefreq: "daily" as const,
          priority: 1.0,
          pageType: "home",
        },
      ]
  ).slice(0, 100);

  const navigationGaps: string[] = [];
  if (orphanUrlsCount > 0) {
    navigationGaps.push(`${orphanUrlsCount} crawled URL(s) have 0 internal inbound links.`);
  }
  if (non200InSitemap.length > 0) {
    navigationGaps.push(`${non200InSitemap.length} non-200 URL(s) should be removed from sitemap.xml.`);
  }
  if (navigationGaps.length === 0) {
    navigationGaps.push("Review primary navigation to ensure all high-priority landing pages stay within 3 clicks.");
  }

  return sitemapNavigationOptimizationDraftSchema.parse({
    xmlSitemapHealth: {
      totalSitemapUrls: sitemapSet.size || generatedEntries.length,
      valid200Urls: valid200Pages.length || generatedEntries.length,
      non200UrlsInSitemap: non200InSitemap,
      orphanUrlsCount,
    },
    clickDepthAnalysis,
    navigationGaps,
    generatedXmlSitemapEntries: generatedEntries,
  });
}

export async function runSitemapNavigationOptimizationTask(
  rawInput: unknown,
  deps: SitemapNavigationOptimizationDeps = {},
): Promise<PipelineResult<SitemapNavigationOptimizationOutput>> {
  const parsed = sitemapNavigationOptimizationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }

  const input = parsed.data;
  if (!deps.callClaude && !isClaudeConfigured()) {
    throw new TaskExecutionError("Self-hosted model is not configured.", 503);
  }

  const callClaude = deps.callClaude;

  return runTaskPipeline<
    SitemapNavigationOptimizationInput,
    { hydratedInput: SitemapNavigationOptimizationInput; pageCount: number },
    SitemapNavigationOptimizationDraft,
    SitemapNavigationOptimizationOutput
  >({
    taskId: "sitemap-navigation-optimization",
    propertyId: input.propertyId,
    schema: sitemapNavigationOptimizationInputSchema,
    rawInput: input,
    maxRetries: 2,
    fetchData: async () => {
      if (input.crawledPages && input.crawledPages.length > 0) {
        return { hydratedInput: input, pageCount: input.crawledPages.length };
      }
      const crawl = input.propertyId
        ? await getLatestCrawlRunForProperty(input.propertyId).catch(() => null)
        : (await listCrawlRuns().catch(() => [])).find((r) => r.status === "completed") ?? null;
      if (crawl) {
        const pages = await getCrawlPages(crawl.id).catch(() => []);
        if (pages.length > 0) {
          const hydratedInput: SitemapNavigationOptimizationInput = {
            ...input,
            sitemapXmlUrls: crawl.queueState.sitemapUrls,
            crawledPages: pages.map((p) => ({
              url: p.url,
              statusCode: p.statusCode,
              inSitemap: p.inSitemap,
              depth: p.depth,
              internalLinks: p.internalLinks,
            })),
          };
          return { hydratedInput, pageCount: pages.length };
        }
      }
      return { hydratedInput: input, pageCount: 0 };
    },
    draftWithClaude: async ({ data, feedback }) => {
      const { system, prompt } = buildSitemapNavigationPrompt({ input: data.hydratedInput, feedback });
      if (callClaude) {
        const rawText = await callClaude({
          system,
          prompt,
          taskId: "sitemap-navigation-optimization",
        });
        const parsedObj = extractJsonObject(rawText);
        const parsedDraft = parsedObj ?? parseSitemapNavigationDraft(rawText);
        const validated = sitemapNavigationOptimizationDraftSchema.safeParse(parsedDraft);
        if (!validated.success) {
          throw new Error(`Claude draft does not match schema: ${validated.error.message}`);
        }
        return validated.data;
      }
      const generated = await generateClaudeTextWithSource({
        system,
        prompt,
        taskId: "sitemap-navigation-optimization",
      });
      if (generated.source === "deterministic") {
        return buildDeterministicSitemapDraft(data.hydratedInput);
      }
      try {
        const parsedObj = extractJsonObject(generated.text) ?? parseSitemapNavigationDraft(generated.text);
        const validated = sitemapNavigationOptimizationDraftSchema.safeParse(parsedObj);
        if (validated.success) return validated.data;
      } catch {
        // fall through
      }
      return buildDeterministicSitemapDraft(data.hydratedInput);
    },
    validate: ({ data, draft }) => validateSitemapNavigationDraft(draft, data.hydratedInput),
    renderTemplate: async ({ data, draft, flags }) =>
      renderSitemapNavigationOptimizationOutput({ input: data.hydratedInput, draft, flags }),
  });
}
