"use client";

import { useEffect, useRef, useState } from "react";
import { apiErrorMessage, apiFetch } from "@/lib/api";
import { downloadBase64WithCountdown, downloadTextWithCountdown } from "@/lib/download-manager";
import { Badge, Button, Input } from "@/components/ui/index";

interface PropertyInput {
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
}

interface Props {
  activeProperty: PropertyInput;
  onSelectProperty?: (prop: PropertyInput) => void;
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

function downloadXlsx(base64: string, filename: string) {
  downloadBase64WithCountdown(
    base64,
    filename,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}

function normalizeWebsiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function fallbackPropertyFromUrl(url: string, current: PropertyInput): PropertyInput {
  let host = "Website";
  try {
    host = new URL(url).hostname.replace(/^www\./, "") || "Website";
  } catch {
    host = "Website";
  }
  const sameUrl =
    current.url.trim().replace(/\/+$/, "").toLowerCase() ===
    url.trim().replace(/\/+$/, "").toLowerCase();
  if (sameUrl && current.name.trim()) {
    return {
      name: current.name.trim(),
      brand: current.brand.trim() || "Independent",
      city: current.city.trim() || "Global",
      state: (current.state.trim() || "US").slice(0, 2).toUpperCase(),
      url,
    };
  }
  return {
    name: host,
    brand: "Independent",
    city: "Global",
    state: "US",
    url,
  };
}

/**
 * The pipeline body of the single Full Audit Pipeline sheet. The sheet owns the
 * title and close button; this component owns step state, progress, cancel and
 * website target resolution.
 */
export function AutoPilotModal({
  activeProperty,
  onSelectProperty,
  onCompleted,
  onOpenStudio,
  onOpenVisibilityDeck,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(PIPELINE_STEPS.filter((step) => step.defaultEnabled).map((step) => step.id)),
  );
  const [steps, setSteps] = useState<StepState[]>(INITIAL_STEPS);
  const [targetUrlInput, setTargetUrlInput] = useState<string>(() => activeProperty.url.trim());
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const crawlRunIdRef = useRef<string | null>(null);
  const activeRunPropertyRef = useRef<PropertyInput>(activeProperty);

  useEffect(() => {
    if (!running && activeProperty.url.trim()) {
      setTargetUrlInput(activeProperty.url.trim());
    }
  }, [activeProperty.url, running]);

  const normalizedInputUrl = normalizeWebsiteUrl(targetUrlInput || activeProperty.url);
  const canRun = Boolean(normalizedInputUrl) && selectedIds.size > 0;

  function updateStep(id: string, patch: Partial<StepState>) {
    setSteps((prev) => prev.map((step) => (step.id === id ? { ...step, ...patch } : step)));
  }

  async function resolveRunProperty(signal: AbortSignal): Promise<PropertyInput> {
    const url = normalizeWebsiteUrl(targetUrlInput || activeProperty.url);
    const sameAsActive =
      Boolean(activeProperty.name.trim()) &&
      activeProperty.url.trim().replace(/\/+$/, "").toLowerCase() ===
        url.replace(/\/+$/, "").toLowerCase();

    if (sameAsActive) {
      const resolved = fallbackPropertyFromUrl(url, activeProperty);
      activeRunPropertyRef.current = resolved;
      return resolved;
    }

    try {
      const res = await fetch("/api/property-autofill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
        signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { property?: Partial<PropertyInput> };
        if (json.property?.url) {
          const detected: PropertyInput = {
            name: json.property.name?.trim() || fallbackPropertyFromUrl(url, activeProperty).name,
            brand: json.property.brand?.trim() || "Independent",
            city: json.property.city?.trim() || "Global",
            state: (json.property.state?.trim() || "US").slice(0, 2).toUpperCase(),
            url: json.property.url,
          };
          activeRunPropertyRef.current = detected;
          onSelectProperty?.(detected);
          return detected;
        }
      }
    } catch {
      // Fall back cleanly to URL-derived metadata if autofill fails or times out
    }

    const fallback = fallbackPropertyFromUrl(url, activeProperty);
    activeRunPropertyRef.current = fallback;
    onSelectProperty?.(fallback);
    return fallback;
  }

  async function request(url: string, body: unknown, signal: AbortSignal) {
    const res = await apiFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(apiErrorMessage(json) || `${url} failed (${res.status})`);
    }
    return json;
  }

  async function executeStep(stepId: string, signal: AbortSignal, propForRun?: PropertyInput): Promise<void> {
    const currentProp = propForRun ?? activeRunPropertyRef.current;
    const targetUrl = normalizeWebsiteUrl(currentProp.url || targetUrlInput || activeProperty.url);

    if (stepId === "site-crawl") {
      updateStep(stepId, { status: "running", detail: "Starting crawl…", progress: 5 });
      const start = (await request("/api/tasks/site-crawl/run", {
        url: targetUrl,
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
      if (current.progress.crawled === 0) {
        throw new Error("Site crawl reached 0 pages. Verify the URL is publicly accessible.");
      }
      updateStep(stepId, {
        status: "done",
        detail: `Completed (${current.progress.crawled} pages crawled)`,
        progress: 100,
      });
      return;
    }

    updateStep(stepId, { status: "running", detail: "Running grounded audit…", progress: 15 });
    const property = {
      name: currentProp.name.trim() || fallbackPropertyFromUrl(targetUrl, currentProp).name,
      brand: currentProp.brand.trim() || "Independent",
      city: currentProp.city.trim() || "Global",
      state: (currentProp.state.trim() || "US").slice(0, 2).toUpperCase(),
      url: targetUrl,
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
      setError("Enter a valid website URL and select at least one pipeline step.");
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setError(null);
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
    let anyFailed = false;
    try {
      const propForRun = await resolveRunProperty(controller.signal);
      for (const step of PIPELINE_STEPS) {
        if (!selectedIds.has(step.id)) continue;
        if (controller.signal.aborted) {
          fatal = true;
          break;
        }
        const stepFailed = await executeStep(step.id, controller.signal, propForRun).then(
          () => false,
          (err) => {
            const aborted = handleFailure(step.id, err);
            if (!aborted) anyFailed = true;
            return aborted;
          },
        );
        if (stepFailed) {
          fatal = true;
          break;
        }
      }
      if (!fatal && !controller.signal.aborted && !anyFailed) {
        onCompleted();
        setFinished(true);
      } else if (!fatal && anyFailed) {
        onCompleted();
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
    updateStep(stepId, { status: "queued", detail: "Retrying…", progress: 0 });
    const propForRun = fallbackPropertyFromUrl(
      normalizeWebsiteUrl(targetUrlInput || activeProperty.url),
      activeRunPropertyRef.current,
    );
    const failedOrAborted = await executeStep(stepId, controller.signal, propForRun).then(
      () => false,
      (err) => {
        handleFailure(stepId, err);
        return true;
      },
    );
    setRunning(false);
    controllerRef.current = null;
    if (!failedOrAborted) {
      setSteps((prev) => {
        const allComplete = prev.every(
          (item) =>
            !selectedIds.has(item.id) ||
            item.status === "done" ||
            item.status === "flagged" ||
            item.status === "skipped",
        );
        if (allComplete) {
          setFinished(true);
          onCompleted();
        }
        return prev;
      });
    }
  }

  async function retryAllFailed() {
    if (running) return;
    const failedIds = steps
      .filter((s) => selectedIds.has(s.id) && s.status === "failed")
      .map((s) => s.id);
    if (failedIds.length === 0) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);
    setError(null);
    const propForRun = fallbackPropertyFromUrl(
      normalizeWebsiteUrl(targetUrlInput || activeProperty.url),
      activeRunPropertyRef.current,
    );

    for (const stepId of failedIds) {
      if (controller.signal.aborted) break;
      updateStep(stepId, { status: "queued", detail: "Retrying…", progress: 0 });
      const aborted = await executeStep(stepId, controller.signal, propForRun).then(
        () => false,
        (err) => handleFailure(stepId, err),
      );
      if (aborted) break;
    }

    setRunning(false);
    controllerRef.current = null;
    setSteps((prev) => {
      const allComplete = prev.every(
        (item) =>
          !selectedIds.has(item.id) ||
          item.status === "done" ||
          item.status === "flagged" ||
          item.status === "skipped",
      );
      if (allComplete) {
        setFinished(true);
      }
      return prev;
    });
    onCompleted();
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

  const doneCount = selectedSteps.filter((s) => s.status === "done").length;
  const flaggedCount = selectedSteps.filter((s) => s.status === "flagged").length;
  const failedCount = selectedSteps.filter((s) => s.status === "failed").length;

  return (
    <div className="space-y-4">
      <div aria-live="polite" className="space-y-2.5 rounded border border-success/25 bg-success-soft px-4 py-3 text-caption text-success-fg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Target Website:{" "}
            <strong>{activeRunPropertyRef.current.name || activeProperty.name || "Any website"}</strong>{" "}
            <span className="break-all">({normalizedInputUrl || "enter a URL below"})</span>
          </span>
          <span className="font-semibold">{pct}% complete</span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            type="url"
            value={targetUrlInput}
            disabled={running}
            onChange={(e) => setTargetUrlInput(e.target.value)}
            placeholder="https://example.com"
            aria-label="Target Website URL"
          />
        </div>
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

      {finished && !hasFailed && (
        <div role="status" className="rounded border border-success/25 bg-success-soft px-4 py-2.5 text-caption text-success-fg">
          Pipeline complete for <strong>{normalizedInputUrl}</strong>: {doneCount} step(s) validated cleanly
          {flaggedCount > 0 ? `, ${flaggedCount} with advisory flags` : ""}. Download deliverables below.
        </div>
      )}

      {error && (
        <div role="alert" className="rounded border border-error/25 bg-error-soft px-4 py-2 text-caption text-error-fg">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={running || !canRun} onClick={() => void startAutoPilot()}>
            {running ? "Running Auto-Pilot…" : finished ? "Re-Run Auto-Pilot" : "Start Auto-Pilot"}
          </Button>
          {hasFailed && !running && (
            <Button variant="secondary" onClick={() => void retryAllFailed()}>
              Retry {failedCount} Failed
            </Button>
          )}
          {running && (
            <Button variant="secondary" onClick={cancelRun}>
              Cancel
            </Button>
          )}
          {finished && (
            <Button
              variant="secondary"
              onClick={() => {
                const slug = (activeRunPropertyRef.current.name || activeProperty.name || "website")
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-");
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
