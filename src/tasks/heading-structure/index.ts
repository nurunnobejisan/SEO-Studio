import { generateClaudeTextWithSource, isClaudeConfigured } from "@/core/claude";
import type { TaskKind } from "../../../ai/types";
import { getCrawlPages, getCrawlRun, getLatestCrawlRunForProperty, listCrawlRuns } from "@/core/crawler";
import { runTaskPipeline, type PipelineResult } from "@/core/pipeline";
import { getPropertyProfile, upsertPropertyProfile } from "@/core/property";
import type { TaskRunFlag } from "@/core/runs";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import type { Property } from "@/lib/types";
import { detectWebsiteVertical, type WebsiteVertical } from "@/tasks/_shared/website-vertical";
import { TaskExecutionError } from "@/tasks/keyword-research";
import {
  buildDeterministicHeadingStructureRows,
  buildHeadingStructurePrompt,
  detectDeterministicHeadingIssues,
  parseHeadingStructureDraft,
} from "./prompt";
import { renderHeadingStructureOutput, type HeadingStructureOutput } from "./render";
import {
  headingStructureInputSchema,
  type HeadingStructureInput,
  type HeadingStructurePageInput,
  type HeadingStructureRowDraft,
} from "./schema";
import { validateHeadingStructureRows } from "./validator";

interface HeadingStructureDataBundle {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  vertical: WebsiteVertical;
  pages: HeadingStructurePageInput[];
  initialFlags: TaskRunFlag[];
}

export interface HeadingStructureDeps {
  callClaude?: (opts: {
    system: string;
    prompt: string;
    maxTokens?: number;
    task?: TaskKind;
    propertyId?: string;
    brand?: string;
  }) => Promise<string>;
}

async function loadLatestKeywordMap(
  propertyId: string | null,
  keywordRunId?: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isSupabaseConfigured()) return map;

  const db = getSupabase();
  let runId = keywordRunId;
  if (!runId && propertyId) {
    const { data } = await db
      .from("runs")
      .select("id")
      .eq("property_id", propertyId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    runId = data?.id as string | undefined;
  }
  if (!runId) return map;

  const { data: rows } = await db
    .from("run_matrix")
    .select("path, primary_keyword")
    .eq("run_id", runId);

  for (const r of rows ?? []) {
    if (r.path && r.primary_keyword) {
      map.set((r.path as string).replace(/\/$/, "") || "/", r.primary_keyword as string);
    }
  }
  return map;
}

export async function runHeadingStructureTask(
  rawInput: unknown,
  deps: HeadingStructureDeps = {},
): Promise<PipelineResult<HeadingStructureOutput>> {
  const parsed = headingStructureInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }

  const input = parsed.data;
  if (!deps.callClaude && !isClaudeConfigured()) {
    throw new TaskExecutionError("Self-hosted model is not configured.", 503);
  }

  let propertyId: string | null = input.propertyId ?? null;
  let property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes"> | null =
    input.property ?? null;

  if (propertyId && !property) {
    property = await getPropertyProfile(propertyId);
  } else if (!propertyId && input.property) {
    const res = await upsertPropertyProfile(input.property).catch(() => ({ propertyId: null }));
    propertyId = res.propertyId;
  }

  if (!property) {
    throw new TaskExecutionError("Property profile or valid propertyId is required.", 400);
  }

  let crawlRun = input.crawlRunId ? await getCrawlRun(input.crawlRunId) : null;
  if (!crawlRun && propertyId) {
    crawlRun = await getLatestCrawlRunForProperty(propertyId);
  }
  if (!crawlRun && !input.crawlRunId) {
    const allRuns = await listCrawlRuns(propertyId ?? undefined);
    crawlRun = allRuns.find((r) => r.status === "completed") ?? null;
  }

  if (!crawlRun) {
    throw new TaskExecutionError(
      "No completed Site Crawl run found for this property. Please run Site Crawl first.",
      400,
    );
  }

  const callClaude = deps.callClaude;

  return runTaskPipeline<
    HeadingStructureInput,
    HeadingStructureDataBundle,
    HeadingStructureRowDraft[],
    HeadingStructureOutput
  >({
    taskId: "heading-structure",
    propertyId,
    schema: headingStructureInputSchema,
    rawInput: input,
    maxRetries: 2,
    fetchData: async () => {
      const rawPages = await getCrawlPages(crawlRun!.id);
      const indexable = rawPages.filter(
        (p) => p.statusCode === 200 && !(p.robotsMeta ?? "").toLowerCase().includes("noindex"),
      );
      const filtered =
        input.pageUrls && input.pageUrls.length > 0
          ? indexable.filter((p) => input.pageUrls!.includes(p.url))
          : indexable;

      if (filtered.length === 0) {
        throw new TaskExecutionError(
          "Site Crawl completed but contains no indexable 200 pages matching the selection.",
          400,
        );
      }

      const vertical = detectWebsiteVertical(filtered, property!);
      const kwMap = await loadLatestKeywordMap(propertyId, input.keywordRunId);
      if (input.keywordMap) {
        for (const [k, v] of Object.entries(input.keywordMap)) {
          kwMap.set(k.replace(/\/$/, "") || "/", v);
        }
      }

      const initialFlags: TaskRunFlag[] = [];
      if (kwMap.size === 0) {
        initialFlags.push({
          code: "missing-keyword-run",
          message: "No approved Keyword Research run found; proceeding without mapped primary keywords.",
          severity: "warning",
        });
      }

      const detIssues = detectDeterministicHeadingIssues(
        filtered.map((p) => ({ url: p.url, headings: p.h1H6 })),
      );

      const pages: HeadingStructurePageInput[] = filtered.map((p) => {
        let pathname = "/";
        try {
          pathname = new URL(p.url).pathname.replace(/\/$/, "") || "/";
        } catch {
          pathname = "/";
        }
        return {
          page: pathname === "/" ? "Home" : pathname.replace(/^\//, ""),
          url: p.url,
          title: p.title ?? "",
          wordCount: p.wordCount,
          headings: p.h1H6,
          primaryKeyword: kwMap.get(p.url) ?? kwMap.get(pathname) ?? "",
          deterministicIssues: detIssues.get(p.url) ?? [],
        };
      });

      return { property: property!, vertical, pages, initialFlags };
    },
    draftWithClaude: async ({ data, feedback }) => {
      const { system, prompt } = buildHeadingStructurePrompt({
        property: data.property,
        pages: data.pages,
        vertical: data.vertical,
        feedback,
      });
      if (callClaude) {
        const raw = await callClaude({
          system,
          prompt,
          maxTokens: 3000,
          task: "metadata_generation",
          ...(propertyId ? { propertyId } : {}),
          ...(data.property.brand ? { brand: data.property.brand } : {}),
        });
        return parseHeadingStructureDraft(raw, data.pages);
      }
      const generated = await generateClaudeTextWithSource({
        system,
        prompt,
        maxTokens: 3000,
        task: "metadata_generation",
        ...(propertyId ? { propertyId } : {}),
        ...(data.property.brand ? { brand: data.property.brand } : {}),
      });
      if (generated.source === "deterministic") {
        return buildDeterministicHeadingStructureRows(data.pages, data.property, data.vertical);
      }
      try {
        return parseHeadingStructureDraft(generated.text, data.pages);
      } catch {
        return buildDeterministicHeadingStructureRows(data.pages, data.property, data.vertical);
      }
    },
    validate: async ({ data, draft }) =>
      validateHeadingStructureRows({
        rows: draft,
        initialFlags: data.initialFlags,
      }),
    renderTemplate: async ({ data, draft, input: inp }) => {
      const output = await renderHeadingStructureOutput({
        property: data.property,
        rows: draft,
        templatePath: inp.templatePath,
      });
      return { outputUrl: output.spreadsheetUrl, output };
    },
  });
}

