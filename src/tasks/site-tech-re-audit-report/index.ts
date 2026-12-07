import { generateClaudeTextWithSource, isClaudeConfigured } from "@/core/claude";
import { runTaskPipeline, type PipelineResult } from "@/core/pipeline";
import { extractJsonObject } from "@/tasks/_shared/website-vertical";
import { TaskExecutionError } from "@/tasks/keyword-research";
import {
  buildSiteTechReAuditPrompt,
  parseSiteTechReAuditDraft,
} from "./prompt";
import {
  renderSiteTechReAuditReportOutput,
  type SiteTechReAuditReportOutput,
} from "./render";
import {
  siteTechReAuditReportDraftSchema,
  siteTechReAuditReportInputSchema,
  type SiteTechReAuditReportDraft,
  type SiteTechReAuditReportInput,
  type TechnicalIssueDeltaItem,
} from "./schema";
import { validateSiteTechReAuditDraft } from "./validator";

export interface SiteTechReAuditDeps {
  callClaude?: (opts: { system: string; prompt: string; maxTokens?: number; taskId?: string }) => Promise<string>;
}

function normalizeImpact(severity: string): TechnicalIssueDeltaItem["impact"] {
  const lower = severity.toLowerCase();
  if (lower.includes("crit")) return "Critical";
  if (lower.includes("high")) return "High";
  if (lower.includes("low")) return "Low";
  return "Medium";
}

function buildDeterministicReAuditDraft(
  input: SiteTechReAuditReportInput,
): SiteTechReAuditReportDraft {
  const prior = input.priorIssues ?? [];
  const current = input.currentFindings ?? [];
  const priorKeys = new Set(prior.map((p) => `${p.url}::${p.issueType}`));
  const currentKeys = new Set(current.map((c) => `${c.url}::${c.issueType}`));

  const deltas: TechnicalIssueDeltaItem[] = [];
  let resolvedCount = 0;
  let persistentCount = 0;
  let regressionCount = 0;

  for (const p of prior) {
    const key = `${p.url}::${p.issueType}`;
    if (currentKeys.has(key)) {
      persistentCount += 1;
      deltas.push({
        url: p.url,
        issueType: p.issueType,
        status: "persistent",
        previousEvidence: `Previously flagged (${p.severity})`,
        currentEvidence: "Still detected in latest crawl",
        impact: normalizeImpact(p.severity),
        resolutionVerification: "Schedule remediation and verify in next crawl.",
      });
    } else {
      resolvedCount += 1;
      deltas.push({
        url: p.url,
        issueType: p.issueType,
        status: "resolved",
        previousEvidence: `Previously flagged (${p.severity})`,
        currentEvidence: "Cleared in current crawl",
        impact: normalizeImpact(p.severity),
        resolutionVerification: "Verified resolved in latest crawl pass.",
      });
    }
  }

  for (const c of current) {
    const key = `${c.url}::${c.issueType}`;
    if (!priorKeys.has(key)) {
      regressionCount += 1;
      deltas.push({
        url: c.url,
        issueType: c.issueType,
        status: prior.length > 0 ? "regression" : "new",
        currentEvidence: `Detected in latest crawl (${c.severity})`,
        impact: normalizeImpact(c.severity),
        resolutionVerification: "Address finding and re-run Technical SEO Audit.",
      });
    }
  }

  const totalPrior = prior.length;
  const resolutionRatePercent =
    totalPrior > 0 ? Math.round((resolvedCount / totalPrior) * 100) : current.length === 0 ? 100 : 0;

  const overallHealthStatus =
    regressionCount > resolvedCount && totalPrior > 0
      ? ("regressed" as const)
      : resolutionRatePercent >= 70
        ? ("significant_improvement" as const)
        : resolvedCount > 0
          ? ("moderate_progress" as const)
          : ("stagnant" as const);

  return siteTechReAuditReportDraftSchema.parse({
    metrics: {
      resolvedCount,
      persistentCount,
      regressionCount,
      resolutionRatePercent,
    },
    issueDeltas: deltas.slice(0, 60),
    overallHealthStatus,
    executiveSummary: `${input.property.name}: ${resolvedCount} resolved, ${persistentCount} persistent, and ${regressionCount} new/regressed findings (${resolutionRatePercent}% resolution rate).`,
    nextActionChecklist: [
      "Resolve any remaining Critical/High persistent issues first.",
      "Re-run Site Crawl and Technical SEO Audit to confirm fixes in production.",
    ],
  });
}

export async function runSiteTechReAuditReportTask(
  rawInput: unknown,
  deps: SiteTechReAuditDeps = {},
): Promise<PipelineResult<SiteTechReAuditReportOutput>> {
  const parsed = siteTechReAuditReportInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }

  const input = parsed.data;
  if (!deps.callClaude && !isClaudeConfigured()) {
    throw new TaskExecutionError("Self-hosted model is not configured.", 503);
  }

  const callClaude = deps.callClaude;

  return runTaskPipeline<
    SiteTechReAuditReportInput,
    { priorCount: number; currentCount: number },
    SiteTechReAuditReportDraft,
    SiteTechReAuditReportOutput
  >({
    taskId: "site-tech-re-audit-report",
    propertyId: input.propertyId,
    schema: siteTechReAuditReportInputSchema,
    rawInput: input,
    maxRetries: 2,
    fetchData: async () => ({
      priorCount: input.priorIssues?.length ?? 0,
      currentCount: input.currentFindings?.length ?? 0,
    }),
    draftWithClaude: async ({ feedback }) => {
      const { system, prompt } = buildSiteTechReAuditPrompt({ input, feedback });
      if (callClaude) {
        const rawText = await callClaude({
          system,
          prompt,
          taskId: "site-tech-re-audit-report",
        });
        const parsedDraft = extractJsonObject(rawText) ?? parseSiteTechReAuditDraft(rawText);
        const validated = siteTechReAuditReportDraftSchema.safeParse(parsedDraft);
        if (!validated.success) {
          throw new Error(`Claude draft does not match schema: ${validated.error.message}`);
        }
        return validated.data;
      }
      const generated = await generateClaudeTextWithSource({
        system,
        prompt,
        taskId: "site-tech-re-audit-report",
      });
      if (generated.source === "deterministic") {
        return buildDeterministicReAuditDraft(input);
      }
      try {
        const parsedDraft = extractJsonObject(generated.text) ?? parseSiteTechReAuditDraft(generated.text);
        const validated = siteTechReAuditReportDraftSchema.safeParse(parsedDraft);
        if (validated.success) return validated.data;
      } catch {
        // fall through
      }
      return buildDeterministicReAuditDraft(input);
    },
    validate: ({ draft }) => validateSiteTechReAuditDraft(draft, input),
    renderTemplate: async ({ draft, flags }) =>
      renderSiteTechReAuditReportOutput({ input, draft, flags }),
  });
}
