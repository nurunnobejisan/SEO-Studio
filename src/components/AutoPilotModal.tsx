"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { apiErrorMessage, apiFetch, isAuthErrorCode } from "@/lib/api";
import { downloadBase64WithCountdown, downloadTextWithCountdown } from "@/lib/download-manager";
import { Badge, Button } from "@/components/ui/index";
import { SignInRequired } from "@/components/shell/SignInRequired";

interface PropertyInput {
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
}

interface Props {
  activeProperty: PropertyInput;
  onClose?: () => void;
  onCompleted: () => void;
  onOpenStudio: () => void;
  onOpenVisibilityDeck: () => void;
}

type StepStatus = "queued" | "running" | "done" | "flagged" | "failed" | "skipped";

interface StepState {
  id: string;
  label: string;
  status: StepStatus;
  detail?: string;
  progress: number;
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

const INITIAL_STEPS: StepState[] = PIPELINE_STEPS.map((step) => ({
  id: step.id,
  label: step.label,
  status: "queued",
  progress: 0,
}));

class PipelineAuthError extends Error {
  constructor(message: string, readonly body?: unknown) {
    super(message);
    this.name = "PipelineAuthError";
  }
}

function downloadXlsx(base64: string, filename: string) {
  downloadBase64WithCountdown(
    base64,
    filename,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}

/**
 * The pipeline body of the single Full Audit Pipeline sheet. The sheet owns the
 * title and close button; this component owns step state, progress, cancel and
 * auth recovery.
 */
export function AutoPilotModal({
  activeProperty,
  onCompleted,
  onOpenStudio,
  onOpenVisibilityDeck,
}: Props) {
  const pathname = usePathname();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(PIPELINE_STEPS.filter((step) => step.defaultEnabled).map((step) => step.id)),
  );
  const [steps, setSteps] = useState<StepState[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const crawlRunIdRef = useRef<string | null>(null);

  const canRun = Boolean(activeProperty.name.trim() && activeProperty.url.trim());

  function updateStep(id: string, patch: Partial<StepState>) {
    setSteps((prev) => prev.map((step) => (step.id === id ? { ...step, ...patch } : step)));
  }

  async function request(url: string, body: unknown, signal: AbortSignal) {
    const res = await apiFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (isAuthErrorCode(res.status, json)) {
      throw new PipelineAuthError(apiErrorMessage(json) || "Operator sign-in required.", json);
    }
    if (!res.ok) {
      throw new Error(apiErrorMessage(json) || `${url} failed (${res.status})`);
    }
    return json;
  }

  async function executeStep(stepId: string, signal: AbortSignal): Promise<void> {
    if (stepId === "site-crawl") {
      updateStep(stepId, { status: "running", detail: "Starting crawl…", progress: 5 });
      const start = (await request("/api/tasks/site-crawl/run", {
        url: activeProperty.url.trim(),
        maxPages: 25,
        crawlDepth: 3,
        batchSize: 10,
      }, signal)) as {
        data?: { crawlRunId: string; status: string; progress: { crawled: number; discovered: number } };
      };
      const first = start.data;
      if (!first) throw new Error("Site crawl failed to start.");
      crawlRunIdRef.current = first.crawlRunId;
      let current = first;
      const crawlProgress = () => {
        const total = Math.max(1, current.progress.discovered);
        return Math.min(95, Math.round((current.progress.crawled / total) * 100));
      };
      updateStep(stepId, {
        detail: `Crawled ${current.progress.crawled} / ${current.progress.discovered} pages…`,
        progress: crawlProgress(),
      });
      while (current.status === "running") {
        const next = (await request("/api/tasks/site-crawl/run", {
          crawlRunId: current.crawlRunId,
          batchSize: 10,
        }, signal)) as {
          data?: { crawlRunId: string; status: string; progress: { crawled: number; discovered: number } };
        };
        if (!next.data) throw new Error("Site crawl batch failed.");
        current = next.data;
        updateStep(stepId, {
          detail: `Crawled ${current.progress.crawled} / ${current.progress.discovered} pages…`,
          progress: crawlProgress(),
        });
      }
      updateStep(stepId, {
        status: "done",
        detail: `Completed (${current.progress.crawled} pages crawled)`,
        progress: 100,
      });
      return;
    }

    updateStep(stepId, { status: "running", detail: "Running deterministic checks…", progress: 10 });
    const property = {
      name: activeProperty.name.trim(),
      brand: activeProperty.brand.trim() || "Independent",
      city: activeProperty.city.trim() || "US",
      state: (activeProperty.state.trim() || "US").slice(0, 2).toUpperCase(),
      url: activeProperty.url.trim(),
      allowedLocations: [],
      excludedLocations: [],
    };
    const json = (await request(`/api/tasks/${stepId}/run`, {
      property,
      ...(crawlRunIdRef.current ? { crawlRunId: crawlRunIdRef.current } : {}),
    }, signal)) as {
      status?: string;
      outputUrl?: string | null;
      flags?: Array<{ message: string }>;
      data?: { xlsxBase64?: string; combinedJsonLdScript?: string };
    };
    const isFlagged = json.status === "Flagged" || (json.flags?.length ?? 0) > 0;
    updateStep(stepId, {
      status: isFlagged ? "flagged" : "done",
      detail: isFlagged ? `${json.flags?.length ?? 1} flag(s) noted` : "Validated with 0 flags",
      progress: 100,
      outputUrl: json.outputUrl ?? null,
      xlsxBase64: json.data?.xlsxBase64 ?? null,
      jsonLdScript: json.data?.combinedJsonLdScript ?? null,
    });
  }

  function handleFailure(stepId: string, err: unknown): boolean {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof PipelineAuthError) {
      updateStep(stepId, { status: "failed", detail: "Operator sign-in required", progress: 0 });
      setAuthRequired(true);
      setError(message);
      return true;
    }
    if (controllerRef.current?.signal.aborted) {
      updateStep(stepId, { status: "skipped", detail: "Cancelled", progress: 0 });
      setError("Pipeline cancelled.");
      return true;
    }
    updateStep(stepId, { status: "failed", detail: message, progress: 0 });
    return false;
  }

  async function startAutoPilot() {
    if (!canRun) {
      setError("Pick a property with a Website URL in the Workspace first.");
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setError(null);
    setAuthRequired(false);
    setRunning(true);
    setFinished(false);
    crawlRunIdRef.current = null;
    setSteps(PIPELINE_STEPS.map((step) => ({
      ...step,
      status: selectedIds.has(step.id) ? "queued" : "skipped",
      progress: 0,
      detail: selectedIds.has(step.id) ? undefined : "Not selected",
    })));

    let fatal = false;
    try {
      for (const step of PIPELINE_STEPS) {
        if (!selectedIds.has(step.id)) continue;
        if (controller.signal.aborted) {
          fatal = true;
          break;
        }
        fatal = await executeStep(step.id, controller.signal).then(() => false, (err) => handleFailure(step.id, err));
        if (fatal) break;
      }
      if (!fatal && !controller.signal.aborted) {
        onCompleted();
        setFinished(true);
      }
    } finally {
      if (controller.signal.aborted || fatal) {
        setSteps((prev) => prev.map((step) =>
          step.status === "running" || step.status === "queued"
            ? { ...step, status: "skipped", detail: "Stopped", progress: 0 }
            : step,
        ));
      }
      setRunning(false);
      controllerRef.current = null;
    }
  }

  function cancelRun() {
    controllerRef.current?.abort();
    setRunning(false);
    setError("Pipeline cancelled.");
    setFinished(false);
  }

  async function retryStep(stepId: string) {
    if (running) return;
    const step = steps.find((item) => item.id === stepId);
    if (!step || step.status !== "failed") return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);
    setError(null);
    setAuthRequired(false);
    updateStep(stepId, { status: "queued", detail: "Retrying…", progress: 0 });
    const fatal = await executeStep(stepId, controller.signal).then(() => false, (err) => handleFailure(stepId, err));
    setRunning(false);
    controllerRef.current = null;
    if (!fatal && !authRequired) {
      setFinished(steps.every((item) =>
        !selectedIds.has(item.id) || item.status === "done" || item.status === "flagged" || item.status === "skipped",
      ));
    }
  }

  const selectedSteps = steps.filter((step) => selectedIds.has(step.id));
  const pct = selectedSteps.length
    ? Math.min(100, Math.round(selectedSteps.reduce((sum, step) => sum + step.progress, 0) / selectedSteps.length))
    : 0;
  const hasFailed = steps.some((step) => selectedIds.has(step.id) && step.status === "failed");

  const STATUS_LABEL: Record<StepStatus, string> = {
    queued: "Queued",
    running: "Running",
    done: "Done",
    flagged: "Flagged",
    failed: "Failed",
    skipped: "Skipped",
  };
  const STATUS_VARIANT: Record<StepStatus, "neutral" | "notice" | "success" | "warning" | "error"> = {
    queued: "neutral",
    running: "notice",
    done: "success",
    flagged: "warning",
    failed: "error",
    skipped: "neutral",
  };

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 rounded border border-success/25 bg-success-soft px-4 py-2.5 text-caption text-success-fg">
        <span>
          Target Property: <strong>{activeProperty.name || "No property selected"}</strong>{" "}
          <span className="break-all">({activeProperty.url || "no URL"})</span>
        </span>
        <span className="font-semibold">{pct}% complete</span>
      </div>

      {(running || finished || hasFailed) && (
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
        >
          <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      )}

      <div className="space-y-2">
        {steps.map((step) => {
          const checked = selectedIds.has(step.id);
          return (
            <div key={step.id} className="flex flex-wrap items-center justify-between gap-3 rounded border border-border bg-surface-2/60 px-3.5 py-2.5">
              <label className="flex min-h-11 items-center gap-2.5 text-caption font-semibold text-text">
                <input
                  type="checkbox"
                  disabled={running}
                  checked={checked}
                  onChange={(event) => {
                    const next = new Set(selectedIds);
                    if (event.target.checked) next.add(step.id);
                    else next.delete(step.id);
                    setSelectedIds(next);
                  }}
                  className="h-4 w-4 rounded border-border-strong"
                />
                <span>{step.label}</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                {step.detail && <span className="text-tiny text-text-muted">{step.detail}</span>}
                <Badge variant={STATUS_VARIANT[step.status]}>{STATUS_LABEL[step.status]}</Badge>
                {step.status === "failed" && (
                  <Button size="sm" variant="secondary" onClick={() => void retryStep(step.id)}>
                    Retry failed step
                  </Button>
                )}
                {step.outputUrl && (
                  <a
                    href={step.outputUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center rounded border border-border bg-surface px-2 py-1 text-tiny font-semibold text-link hover:bg-surface-2"
                  >
                    Open
                  </a>
                )}
                {step.xlsxBase64 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => downloadXlsx(step.xlsxBase64!, `${step.id}.xlsx`)}
                  >
                    .xlsx
                  </Button>
                )}
                {step.jsonLdScript && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      void navigator.clipboard.writeText(step.jsonLdScript!);
                      setCopiedStepId(step.id);
                      setTimeout(() => setCopiedStepId(null), 2000);
                    }}
                  >
                    {copiedStepId === step.id ? "Copied" : "Copy JSON-LD"}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {authRequired && (
        <SignInRequired
          nextPath={pathname || "/"}
          description="The crawl and full audit work without signing in. The remaining pipeline steps require an operator session."
        />
      )}
      {error && !authRequired && (
        <div role="alert" className="rounded border border-error/25 bg-error-soft px-4 py-2 text-caption text-error-fg">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={running || !canRun} onClick={() => void startAutoPilot()}>
            {running ? "Running Auto-Pilot…" : finished ? "Re-Run Auto-Pilot" : "Start Auto-Pilot"}
          </Button>
          {running && (
            <Button variant="secondary" onClick={cancelRun}>
              Cancel
            </Button>
          )}
          {finished && (
            <Button
              variant="secondary"
              onClick={() => {
                const slug = (activeProperty.name || "property").toLowerCase().replace(/[^a-z0-9]+/g, "-");
                for (const step of steps) {
                  if (step.xlsxBase64) downloadXlsx(step.xlsxBase64, `${slug}-${step.id}.xlsx`);
                  if (step.jsonLdScript) {
                    downloadTextWithCountdown(`${slug}-schema-markup.json`, step.jsonLdScript, "application/ld+json");
                  }
                }
              }}
            >
              Download All Audit Deliverables
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={onOpenStudio}>Next: Keyword Matrix →</Button>
          <Button variant="ghost" onClick={onOpenVisibilityDeck}>Next: Visibility Deck →</Button>
        </div>
      </div>
    </div>
  );
}
