import { NextRequest, NextResponse } from "next/server";
import { validateTargetUrl } from "@/core/crawler/url";
import { adapterStatus, getProviderAdapters } from "@/core/visibility/adapters";
import { detectGaps } from "@/core/visibility/gap-detector";
import { runVisibilityTracker, summarizeResults } from "@/core/visibility/tracker";
import { listVisibilityRuns, saveVisibilityRun } from "@/core/visibility/store";
import { buildGapPatchPlans } from "../../../../healing/gap-plans";
import { buildCitabilityScore } from "../../../../rules/geo/citability";
import type { PageSnapshot } from "../../../../rules/types";
import { buildGeoVisibilityScore, labelProviderMetrics } from "@/core/visibility/score";
import { isAuthenticatedPrincipal, principalFromRequest } from "@/lib/platform/auth";
import type {
  PromptIntent,
  PromptResult,
  ProviderId,
  VisibilityMode,
  VisibilityRun,
} from "@/core/visibility/types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

const PROVIDER_IDS: ProviderId[] = ["chatgpt", "claude", "perplexity", "gemini", "ai_overviews"];
const INTENTS: PromptIntent[] = ["comparison", "local", "transactional", "informational", "branded"];

/**
 * Self-hosted visibility contract (Phase 3):
 *
 * - `GET /api/visibility?targetUrl=…` returns stored runs and `adapterStatus()`.
 *   All hosted adapters report `configured: false` / unavailable.
 * - `POST /api/visibility` with `{ targetUrl, … }` runs the deterministic
 *   tracker: buyer prompts are still generated, but every provider row is
 *   recorded as `unavailable` (no hosted AI-engine request is made).
 * - `POST /api/visibility` with `{ targetUrl, brand?, mode?, csv }` imports
 *   citation data from CSV instead. CSV columns (header row required):
 *     `prompt,provider,available,mentioned,ownCitations,citations,answerDate`
 *   `provider` must be one of PROVIDER_IDS; `available`/`mentioned` are
 *   `true|false`; `citations` is a `;`-separated URL list; `answerDate` is an
 *   ISO timestamp. `intent` is optional (one of INTENTS). Unknown/absent values
 *   are ignored. The saved run has `id` prefixed with `csv_`.
 *
 * Both POST variants return `{ success, run, gaps, patchPlans, providers }`.
 * No third-party API key is read and no hosted URL is fetched.
 */

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function truthy(value: string | undefined): boolean {
  return ["true", "yes", "1"].includes((value ?? "").trim().toLowerCase());
}

function parseImportCsv(csv: string, targetUrl: string): PromptResult[] {
  const lines = csv.replace(/\r\n/g, "\n").split("\n").filter((line) => line.trim());
  if (lines.length < 2) {
    throw new Error("CSV must contain a header row and at least one data row");
  }
  const header = splitCsvLine(lines[0]!).map((cell) => cell.toLowerCase());
  const column = (row: string[], name: string): string | undefined => {
    const index = header.indexOf(name);
    return index >= 0 ? row[index] : undefined;
  };
  const results: PromptResult[] = [];
  for (const line of lines.slice(1)) {
    const row = splitCsvLine(line);
    const prompt = column(row, "prompt")?.trim();
    if (!prompt) continue;
    const providerRaw = (column(row, "provider") ?? "chatgpt").trim() as ProviderId;
    const provider = PROVIDER_IDS.includes(providerRaw) ? providerRaw : "chatgpt";
    const available = truthy(column(row, "available"));
    const intentRaw = (column(row, "intent") ?? "").trim() as PromptIntent;
    const brand = (column(row, "brand") ?? "").trim();
    const answerDate = column(row, "answerdate") ?? new Date().toISOString();
    const citationsRaw = column(row, "citations") ?? "";
    const domain = (() => {
      try {
        return new URL(targetUrl).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    })();
    results.push({
      promptId: `csv_${results.length + 1}`,
      prompt,
      intent: INTENTS.includes(intentRaw) ? intentRaw : comparisonIntent(prompt, brand),
      branded: truthy(column(row, "branded")) || Boolean(brand && prompt.toLowerCase().includes(brand.toLowerCase())),
      provider,
      available,
      ...(available ? {} : { reason: column(row, "reason") || "Imported as unavailable" }),
      mentioned: available ? truthy(column(row, "mentioned")) : null,
      mentionCount: available && truthy(column(row, "mentioned")) ? 1 : 0,
      ownCitations: available ? Number.parseInt(column(row, "owncitations") ?? "0", 10) || 0 : null,
      citations: citationsRaw
        .split(";")
        .map((url) => url.trim())
        .filter(Boolean)
        .map((url) => {
          let importedDomain = domain;
          let source: "own" | "competitor" | "social" | "informational" | "other" = "other";
          try {
            importedDomain = new URL(url).hostname.replace(/^www\./, "");
            source = importedDomain === domain ? "own" : "other";
          } catch {
            // Keep the raw URL as a citation even when it is not parseable.
          }
          return { url, domain: importedDomain, source };
        }),
      model: "csv-import",
      answeredAt: Number.isNaN(Date.parse(answerDate)) ? new Date().toISOString() : new Date(answerDate).toISOString(),
    });
  }
  if (results.length === 0) throw new Error("CSV contained no rows with a prompt");
  return results;
}

function comparisonIntent(prompt: string, brand: string): PromptIntent {
  if (brand && prompt.toLowerCase().includes(brand.toLowerCase())) return "branded";
  return /\bbest\b|\btop\b|vs\.?\b/i.test(prompt) ? "comparison" : "informational";
}

function importedRun(
  targetUrl: string,
  brand: string,
  mode: VisibilityMode,
  results: PromptResult[],
): VisibilityRun {
  const now = new Date().toISOString();
  const promptIds = [...new Set(results.map((result) => result.promptId))];
  return {
    id: `csv_${Date.now()}`,
    targetUrl,
    brand,
    mode,
    startedAt: now,
    finishedAt: now,
    providersRequested: [...new Set(results.map((result) => result.provider))],
    results,
    summary: summarizeResults(promptIds, results, getProviderAdapters()),
  };
}

/** Accept an already-crawled page snapshot for the additive on-page component. */
function parsePageSnapshot(value: unknown): PageSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<PageSnapshot>;
  if (
    typeof candidate.url !== "string" ||
    typeof candidate.hostname !== "string" ||
    !Array.isArray(candidate.headings) ||
    !Array.isArray(candidate.jsonLd)
  ) {
    return null;
  }
  return candidate as PageSnapshot;
}

export async function GET(req: NextRequest) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { searchParams } = new URL(req.url);
  const targetUrl = searchParams.get("targetUrl") || undefined;
  const runs = await listVisibilityRuns({ targetUrl, limit: 5 });
  return NextResponse.json(
    {
      success: true,
      providers: adapterStatus(),
      importContract:
        "POST { targetUrl, brand?, mode?, csv } with CSV columns prompt,provider,available,mentioned,ownCitations,citations,answerDate",
      runs: runs.map((run) => ({
        id: run.id,
        targetUrl: run.targetUrl,
        brand: run.brand,
        finishedAt: run.finishedAt,
        summary: run.summary,
      })),
      // Additive: no page snapshot is stored with a run, so this is provider-only.
      geoScore: runs[0] ? buildGeoVisibilityScore({ citability: null, summary: runs[0].summary }) : null,
    },
    { headers: NO_STORE },
  );
}

export async function POST(req: NextRequest) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const body = await req.json().catch(() => ({}));
  const targetUrl = typeof body.targetUrl === "string" ? body.targetUrl.trim() : "";
  if (!targetUrl) {
    return NextResponse.json({ error: "targetUrl is required" }, { status: 400, headers: NO_STORE });
  }
  if (!validateTargetUrl(targetUrl)) {
    return NextResponse.json(
      { error: "targetUrl must be a public http(s) URL" },
      { status: 400, headers: NO_STORE },
    );
  }

  const mode: VisibilityMode = body.mode === "universal" ? "universal" : "hotel";
  const brand = typeof body.brand === "string" ? body.brand : "";
  const providers = Array.isArray(body.providers)
    ? (body.providers as string[]).filter((value): value is ProviderId => PROVIDER_IDS.includes(value as ProviderId))
    : undefined;

  try {
    let run: VisibilityRun;
    if (typeof body.csv === "string" && body.csv.trim()) {
      // CSV import: data is supplied by the operator; no hosted query is made.
      run = importedRun(targetUrl, brand, mode, parseImportCsv(body.csv, targetUrl));
    } else {
      run = await runVisibilityTracker({
        targetUrl,
        brand: brand || undefined,
        mode,
        city: typeof body.city === "string" ? body.city : undefined,
        category: typeof body.category === "string" ? body.category : undefined,
        audience: typeof body.audience === "string" ? body.audience : undefined,
        features: Array.isArray(body.features)
          ? body.features.filter((f: unknown) => typeof f === "string")
          : undefined,
        competitorDomains: Array.isArray(body.competitorDomains)
          ? body.competitorDomains.filter((value: unknown) => typeof value === "string")
          : undefined,
        maxPrompts: typeof body.maxPrompts === "number" ? body.maxPrompts : undefined,
        providers,
      });
    }
    await saveVisibilityRun(run);
    const gaps = detectGaps(run);
    const plans = buildGapPatchPlans(gaps);
    const snapshot = parsePageSnapshot(body.pageSnapshot);
    return NextResponse.json(
      {
        success: true,
        run,
        gaps,
        // Reviewable only; nothing is applied without operator approval.
        patchPlans: plans,
        providers: adapterStatus(),
        // Additive provenance-typed score and labelled provider metrics.
        geoScore: buildGeoVisibilityScore({
          citability: snapshot ? buildCitabilityScore(snapshot) : null,
          summary: run.summary,
        }),
        providerMetrics: labelProviderMetrics(run.summary.byProvider),
        recommendations: plans.map((plan) => ({
          planId: plan.planId,
          prompt: plan.prompt,
          severity: plan.severity,
          status: plan.status,
          autoApply: plan.autoApply,
        })),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return NextResponse.json(
      { error: "Visibility run failed", details: err instanceof Error ? err.message : String(err) },
      { status: 500, headers: NO_STORE },
    );
  }
}
