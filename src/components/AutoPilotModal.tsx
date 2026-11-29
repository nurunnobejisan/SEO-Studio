"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { downloadBase64WithCountdown, downloadTextWithCountdown } from "@/lib/download-manager";
import { Button } from "@/components/ui/index";
import { PanelCard as Card } from "@/components/data/index";
import { SETUP_FREE_STACK_URL } from "@/core/storage";
import { copyToClipboard } from "@/lib/clipboard";

interface PropertyInput {
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
}

interface Props {
  activeProperty: PropertyInput;
  onClose: () => void;
  onCompleted: () => void;
  onOpenStudio: () => void;
  onOpenVisibilityDeck: () => void;
}

type StepStatus = "idle" | "running" | "done" | "flagged" | "error" | "skipped";

interface CodedError extends Error {
  code?: string;
}

function codedError(message: string, code?: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

/** Upper bound so a stuck crawl can never leave step 1 spinning forever. */
export function crawlMaxIterations(maxPages: number, batchSize: number): number {
  const safeBatch = Math.max(1, batchSize);
  const safePages = Math.max(1, maxPages);
  return Math.ceil(safePages / safeBatch) + 5;
}

/** The state transition applied when the crawl throws: step 1 is never left running. */
export function stepsAfterCrawlFailure(steps: StepState[], message: string): StepState[] {
  return steps.map((s) => (s.id === "site-crawl" ? { ...s, status: "error" as const, detail: message } : s));
}

/** Terminal statuses count as finished; "running"/"idle" never do. */
export function pipelinePercent(steps: StepState[], selectedIds: Set<string>): number {
  const finished = new Set<StepStatus>(["done", "flagged", "error", "skipped"]);
  const total = [...selectedIds].filter((id) => PIPELINE_STEPS.some((s) => s.id === id)).length || 1;
  const count = steps.filter((s) => selectedIds.has(s.id) && finished.has(s.status)).length;
  return Math.min(100, Math.round((count / total) * 100));
}

export interface StepState {
  id: string;
  label: string;
  status: StepStatus;
  detail?: string;
  outputUrl?: string | null;
  xlsxBase64?: string | null;
  jsonLdScript?: string | null;
}

const PIPELINE_STEPS: Array<{ id: string; label: string; defaultEnabled: boolean }> = [
  { id: "site-crawl", label: "1. Site Crawl (Robots, Sitemap & Pages)", defaultEnabled: true },
  { id: "technical-audit", label: "2. Technical SEO Audit", defaultEnabled: true },
  { id: "duplicate-content-audit", label: "3. Duplicate & Thin Content Audit", defaultEnabled: true },
  { id: "image-optimization", label: "4. Image & Alt Text Optimization", defaultEnabled: true },
  { id: "schema-markup", label: "5. Schema.org JSON-LD Markup", defaultEnabled: true },
  { id: "title-meta", label: "6. Title & Meta Description", defaultEnabled: true },
  { id: "heading-structure", label: "7. Heading Structure (H1–H6)", defaultEnabled: true },
];

function downloadXlsx(base64: string, filename: string) {
  downloadBase64WithCountdown(
    base64,
    filename,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}

export function AutoPilotModal({
  activeProperty,
  onClose,
  onCompleted,
  onOpenStudio,
  onOpenVisibilityDeck,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(PIPELINE_STEPS.filter((s) => s.defaultEnabled).map((s) => s.id)),
  );
  const [steps, setSteps] = useState<StepState[]>(() =>
    PIPELINE_STEPS.map((s) => ({ id: s.id, label: s.label, status: "idle" })),
  );
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);

  const canRun = Boolean(activeProperty.name.trim() && activeProperty.url.trim());

  const updateStep = (id: string, patch: Partial<StepState>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  async function runSiteCrawlLoop(): Promise<string> {
    const maxPages = 50;
    const batchSize = 10;
    const maxIterations = crawlMaxIterations(maxPages, batchSize);
    updateStep("site-crawl", { status: "running", detail: "Starting crawl..." });
    const startRes = await apiFetch("/api/tasks/site-crawl/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: activeProperty.url.trim(),
        maxPages,
        crawlDepth: 3,
        batchSize,
      }),
    });
    const startJson = (await startRes.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      data?: {
        crawlRunId: string;
        status: string;
        progress: { crawled: number; discovered: number };
      };
    };
    if (!startRes.ok || !startJson.data) {
      throw codedError(startJson.error || "Site crawl failed to start.", startJson.code);
    }

    let current = startJson.data;
    updateStep("site-crawl", {
      status: "running",
      detail: `Crawled ${current.progress.crawled} / ${current.progress.discovered} pages...`,
    });

    let iterations = 0;
    while (current.status === "running") {
      if (iterations >= maxIterations) throw codedError("Crawl did not finish");
      iterations += 1;
      const stepRes = await apiFetch("/api/tasks/site-crawl/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crawlRunId: current.crawlRunId,
          batchSize,
        }),
      });
      const stepJson = (await stepRes.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        data?: {
          crawlRunId: string;
          status: string;
          progress: { crawled: number; discovered: number };
        };
      };
      if (!stepRes.ok || !stepJson.data) {
        throw codedError(stepJson.error || "Site crawl batch failed.", stepJson.code);
      }
      current = stepJson.data;
      updateStep("site-crawl", {
        status: "running",
        detail: `Crawled ${current.progress.crawled} / ${current.progress.discovered} pages...`,
      });
    }

    updateStep("site-crawl", {
      status: "done",
      detail: `Completed (${current.progress.crawled} pages crawled)`,
    });
    return current.crawlRunId;
  }

  async function startAutoPilot() {
    if (!canRun) {
      setError("Pick a property with a Website URL in the Zero-Type Workspace first.");
      return;
    }
    setError(null);
    setErrorCode(null);
    setRunning(true);
    setFinished(false);
    setSteps(PIPELINE_STEPS.map((s) => ({ id: s.id, label: s.label, status: "idle" })));

    let crawlRunId: string | undefined;

    try {
      if (selectedIds.has("site-crawl")) {
        try {
          crawlRunId = await runSiteCrawlLoop();
        } catch (crawlErr) {
          const err = crawlErr as CodedError;
          // A failed crawl must never leave step 1 "running", and none of the
          // dependent steps may start on a missing/incomplete crawl.
          setSteps((prev) => stepsAfterCrawlFailure(prev, err.message));
          setError(err.message);
          setErrorCode(err.code ?? null);
          return;
        }
      } else {
        updateStep("site-crawl", { status: "skipped", detail: "Using latest existing Site Crawl" });
      }

      const propertyPayload = {
        name: activeProperty.name.trim(),
        brand: activeProperty.brand.trim() || "Independent",
        city: activeProperty.city.trim() || "US",
        state: (activeProperty.state.trim() || "US").slice(0, 2).toUpperCase(),
        url: activeProperty.url.trim(),
        allowedLocations: [],
        excludedLocations: [],
      };

      for (const step of PIPELINE_STEPS) {
        if (step.id === "site-crawl") continue;
        if (!selectedIds.has(step.id)) {
          updateStep(step.id, { status: "skipped" });
          continue;
        }

        updateStep(step.id, { status: "running", detail: "Running grounded AI + validation..." });
        try {
          const res = await apiFetch(`/api/tasks/${step.id}/run`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              property: propertyPayload,
              ...(crawlRunId ? { crawlRunId } : {}),
            }),
          });
          const json = (await res.json()) as {
            error?: string;
            status?: string;
            outputUrl?: string | null;
            flags?: Array<{ message: string }>;
            data?: {
              xlsxBase64?: string;
              combinedJsonLdScript?: string;
            };
          };
          if (!res.ok || !json.data) {
            throw new Error(json.error || `${step.label} failed`);
          }
          const isFlagged = json.status === "Flagged" || (json.flags?.length ?? 0) > 0;
          updateStep(step.id, {
            status: isFlagged ? "flagged" : "done",
            detail: isFlagged
              ? `${json.flags?.length ?? 1} flag(s) noted`
              : "Validated with 0 flags",
            outputUrl: json.outputUrl ?? null,
            xlsxBase64: json.data.xlsxBase64 ?? null,
            jsonLdScript: json.data.combinedJsonLdScript ?? null,
          });
        } catch (stepErr) {
          updateStep(step.id, {
            status: "error",
            detail: (stepErr as Error).message,
          });
        }
      }

      onCompleted();
      setFinished(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const pct = pipelinePercent(steps, selectedIds);

  return (
    <Card
      title="Auto-Pilot SEO Pipeline"
      subtitle="Automatically runs Site Crawl and chains your On-Page & Technical modules with zero typing."
      actions={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        {canRun ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-caption text-emerald-900">
            <span>
              Target Property: <strong>{activeProperty.name}</strong> ({activeProperty.url})
            </span>
            <span className="font-semibold">{pct}% complete</span>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-caption text-amber-900">
            Select a property with a URL from <strong>Pick Trained Client</strong> or <strong>1-Click Presets</strong> first.
          </div>
        )}

        {(running || finished) && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        <div className="space-y-2">
          {steps.map((step) => {
            const checked = selectedIds.has(step.id);
            return (
              <div
                key={step.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <label className="flex items-center gap-2.5 text-caption font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    disabled={running}
                    checked={checked}
                    onChange={(e) => {
                      const next = new Set(selectedIds);
                      if (e.target.checked) next.add(step.id);
                      else next.delete(step.id);
                      setSelectedIds(next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  />
                  <span>{step.label}</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {step.detail && <span className="text-tiny text-slate-500">{step.detail}</span>}
                  {step.status === "running" && (
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-micro font-bold text-sky-700">
                      Running
                    </span>
                  )}
                  {step.status === "done" && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-micro font-bold text-emerald-700">
                      Done
                    </span>
                  )}
                  {step.status === "flagged" && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-micro font-bold text-amber-800">
                      Flagged
                    </span>
                  )}
                  {step.status === "error" && (
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-micro font-bold text-rose-700">
                      Error
                    </span>
                  )}
                  {step.outputUrl && (
                    <a
                      href={step.outputUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-tiny font-semibold text-hilton hover:bg-slate-100"
                    >
                      Open
                    </a>
                  )}
                  {step.xlsxBase64 && (
                    <button
                      type="button"
                      onClick={() => downloadXlsx(step.xlsxBase64!, `${step.id}.xlsx`)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-tiny font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      .xlsx
                    </button>
                  )}
                  {step.jsonLdScript && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!(await copyToClipboard(step.jsonLdScript!))) return;
                        setCopiedStepId(step.id);
                        setTimeout(() => setCopiedStepId(null), 2000);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-tiny font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedStepId === step.id ? "Copied" : "Copy JSON-LD"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-caption text-rose-700">
            {error}
            {errorCode === "storage_not_configured" && (
              <span className="mt-1 block">
                <a href={SETUP_FREE_STACK_URL} target="_blank" rel="noreferrer" className="underline font-semibold">
                  docs/SETUP_FREE_STACK.md
                </a>
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={running || !canRun} onClick={() => void startAutoPilot()}>
              {running ? "Running Auto-Pilot..." : finished ? "Re-Run Auto-Pilot" : "Start Auto-Pilot"}
            </Button>
            {finished && (
              <button
                type="button"
                onClick={() => {
                  const propertySlug = (activeProperty.name || "hotel").toLowerCase().replace(/[^a-z0-9]+/g, "-");
                  for (const s of steps) {
                    if (s.xlsxBase64) {
                      downloadXlsx(s.xlsxBase64, `${propertySlug}-${s.id}.xlsx`);
                    }
                    if (s.jsonLdScript) {
                      downloadTextWithCountdown(
                        `${propertySlug}-schema-markup.json`,
                        s.jsonLdScript,
                        "application/ld+json",
                      );
                    }
                  }
                }}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-caption font-bold text-emerald-800 transition hover:bg-emerald-100 shadow-sm"
              >
                Download All Audit Deliverables
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onOpenStudio}>
              Next: Keyword Matrix &rarr;
            </Button>
            <Button variant="secondary" onClick={onOpenVisibilityDeck}>
              Next: Visibility Deck &rarr;
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

