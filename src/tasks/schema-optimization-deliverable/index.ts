import { generateClaudeText, isClaudeConfigured } from "@/core/claude";
import type { TaskKind } from "../../../ai/types";
import { getCrawlPages } from "@/core/crawler";
import { runTaskPipeline, type PipelineResult, type ValidationOutcome } from "@/core/pipeline";
import type { TaskRunFlag } from "@/core/runs";
import { resolvePropertyAndCrawl, type PropertySummary } from "@/tasks/_shared/crawl-context";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { buildSchemaOptimizationPrompt, parseSchemaOptimizationDraft } from "./prompt";
import { renderSchemaOptimizationDeliverable } from "./render";
import {
  schemaOptimizationInputSchema,
  type SchemaOptimizationDeliverable,
  type SchemaOptimizationInput,
} from "./schema";
import { validateSchemaOptimizationDeliverable } from "./validator";

interface SchemaOptimizationDataBundle {
  input: SchemaOptimizationInput;
  property: PropertySummary;
  initialFlags: TaskRunFlag[];
}

export interface SchemaOptimizationDeps {
  callClaude?: (opts: {
    system: string;
    prompt: string;
    maxTokens?: number;
    taskId?: string;
    task?: TaskKind;
    propertyId?: string;
    brand?: string;
  }) => Promise<string>;
}

export async function runSchemaOptimizationDeliverableTask(
  rawInput: unknown,
  deps: SchemaOptimizationDeps = {},
): Promise<PipelineResult<SchemaOptimizationDeliverable & { markdown: string }>> {
  const parsed = schemaOptimizationInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }

  const input = parsed.data;
  if (!deps.callClaude && !isClaudeConfigured()) {
    throw new TaskExecutionError("Self-hosted model is not configured.", 503);
  }

  let property: PropertySummary;
  let propertyId: string | undefined;
  let crawlPages: SchemaOptimizationInput["crawledPages"] = input.crawledPages;

  const inputWithIds = input as SchemaOptimizationInput & { propertyId?: string; crawlRunId?: string };
  if (inputWithIds.propertyId) {
    const resolved = await resolvePropertyAndCrawl({
      propertyId: inputWithIds.propertyId,
      property: input.property,
      crawlRunId: inputWithIds.crawlRunId,
    });
    property = resolved.property;
    propertyId = resolved.propertyId ?? undefined;
    if (!crawlPages || crawlPages.length === 0) {
      const rawPages = await getCrawlPages(resolved.crawlRun.id);
      crawlPages = rawPages
        .filter((p) => p.statusCode === 200)
        .slice(0, 20)
        .map((p) => ({
          url: p.url,
          title: p.title,
          metaDescription: p.metaDescription,
          h1: p.h1H6.find((h) => h.level === 1)?.text ?? "",
          jsonLd: p.jsonLd.slice(0, 2),
        }));
    }
  } else {
    property = {
      name: input.property.name,
      brand: input.property.brand,
      url: input.property.url ?? input.targetUrl ?? "",
      city: input.property.city,
      state: input.property.state,
      notes: input.property.notes ?? null,
    };
    propertyId = undefined;
  }

  const callClaude = deps.callClaude ?? generateClaudeText;
  const effectiveInput: SchemaOptimizationInput = { ...input, crawledPages: crawlPages };

  return runTaskPipeline<
    SchemaOptimizationInput,
    SchemaOptimizationDataBundle,
    SchemaOptimizationDeliverable,
    SchemaOptimizationDeliverable & { markdown: string }
  >({
    taskId: "schema-optimization-deliverable",
    propertyId,
    schema: schemaOptimizationInputSchema,
    rawInput: input,
    maxRetries: 2,
    fetchData: async () => {
      const initialFlags: TaskRunFlag[] = [];
      if (!crawlPages || crawlPages.length === 0) {
        initialFlags.push({
          code: "no-crawl-grounding",
          message: "No crawled pages provided; deliverable must rely only on verified target URL/supplementary facts.",
          severity: "warning",
        });
      }
      return { input: effectiveInput, property, initialFlags };
    },
    draftWithClaude: async ({ data, feedback }) => {
      const { system, prompt } = buildSchemaOptimizationPrompt({ input: data.input, feedback });
      const text = await callClaude({
        system,
        prompt,
        maxTokens: 8192,
        taskId: "schema-optimization-deliverable",
        task: "schema_generation" as TaskKind,
        ...(propertyId ? { propertyId } : {}),
        ...(data.property.brand ? { brand: data.property.brand } : {}),
      });
      return parseSchemaOptimizationDraft(text) as SchemaOptimizationDeliverable;
    },
    validate: ({ data, draft }): ValidationOutcome<SchemaOptimizationDeliverable> => {
      const outcome = validateSchemaOptimizationDeliverable(draft);
      const flags: TaskRunFlag[] = [...data.initialFlags];
      if (!outcome.success) {
        for (const err of outcome.errors) {
          flags.push({ code: "schema-deliverable-validation", message: err, severity: "error" });
        }
      }
      return {
        valid: outcome.success,
        flags,
        normalized: outcome.data,
        feedback: outcome.success ? undefined : outcome.errors,
      };
    },
    renderTemplate: async ({ draft }) => {
      const markdown = renderSchemaOptimizationDeliverable(draft);
      return { outputUrl: null, output: { ...draft, markdown } };
    },
  });
}
