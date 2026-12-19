"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  FileText,
  Globe,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  clearActiveUnifiedAuditId,
  getActiveUnifiedAudit,
  listUnifiedAudits,
  type UnifiedAuditSnapshot,
  type UnifiedAuditStageStatus,
} from "@/lib/unified-audit-store";
import {
  normalizeTargetUrl,
  runOrchestratedStudioAudit,
} from "@/lib/studio-orchestrator";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";
import { useHospitalityStore } from "@/core/hospitality/store";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { buildExecutivePdfHtml, triggerExecutivePdfDownload } from "@/lib/studio-pdf-report";

const SAMPLE_URLS = [
  { label: "Boutique Hotel", url: "https://panpacific.com" },
  { label: "Bangla News Portal", url: "https://prothomalo.com" },
  { label: "SaaS Product", url: "https://vercel.com" },
];

export function UnifiedHomeExperience() {
  const { activeProperty: hospProp, updateActiveProperty } = useHospitalityStore();
  const { updateProperty: updateWsProperty } = useWorkspace();
  const [urlInput, setUrlInput] = React.useState("");
  const [autoPdf, setAutoPdf] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [stages, setStages] = React.useState<UnifiedAuditStageStatus[]>([]);
  const [logs, setLogs] = React.useState<string[]>([]);
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [activeSnapshot, setActiveSnapshot] = React.useState<UnifiedAuditSnapshot | null>(null);
  const [recentAudits, setRecentAudits] = React.useState<UnifiedAuditSnapshot[]>([]);
  const [issueFilter, setIssueFilter] = React.useState<"all" | "critical" | "warning" | "passed" | "unavailable">("all");
  const [compUrl, setCompUrl] = React.useState("");
  const [compLoading, setCompLoading] = React.useState(false);
  const [selectedPillar, setSelectedPillar] = React.useState<string | null>(null);
  const [psiLoading, setPsiLoading] = React.useState(false);
  const [agencyName, setAgencyName] = React.useState("SEO & GEO Studio");
  const [issueSearch, setIssueSearch] = React.useState("");
  const [copiedFixId, setCopiedFixId] = React.useState<string | null>(null);
  const [copiedJsonLd, setCopiedJsonLd] = React.useState(false);
  const [compResult, setCompResult] = React.useState<{ url: string; seo: number; geo: number; words: number; titlePx: number } | null>(null);

  React.useEffect(() => {
    void (async () => {
      const [active, recent] = await Promise.all([
        getActiveUnifiedAudit(),
        listUnifiedAudits(),
      ]);
      if (active) setActiveSnapshot(active);
      setRecentAudits(recent);
    })();
  }, []);

  React.useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [running]);

  const handleRun = async (target?: string) => {
    const raw = target ?? urlInput;
    const validation = validatePublicAuditUrl(raw);
    if (!validation.ok) {
      setError(validation.reason);
      return;
    }
    const normalized = validation.normalizedUrl;
    setError(null);
    setUrlInput(normalized);
    setRunning(true);
    setElapsedSec(0);
    setLogs([]);
    try {
      const result = await runOrchestratedStudioAudit(normalized, {
        onStageUpdate: (next) => setStages(next),
        onLog: (line) => setLogs((prev) => [...prev.slice(-14), line]),
      });
      setActiveSnapshot(result);
      setRecentAudits(await listUnifiedAudits());
      // Sync audited URL across the entire workspace (/geo, /overview, /audit, /dashboard, /reports)
      updateActiveProperty({
        name: result.hostname,
        domain: result.hostname,
        nap: { ...hospProp.nap, name: result.hostname, website: result.url },
      });
      updateWsProperty({ name: result.hostname, url: result.url });
      if (autoPdf) {
        triggerExecutivePdfDownload(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audit failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleReset = () => {
    clearActiveUnifiedAuditId();
    setActiveSnapshot(null);
    setStages([]);
    setLogs([]);
    setError(null);
  };

  const completedCount = stages.filter((s) => s.status === "completed").length;
  const progressPct = stages.length > 0 ? Math.round((completedCount / stages.length) * 100) : 0;

  if (!activeSnapshot && !running) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
          <div className="text-caption text-text">
            <span className="font-semibold">Universal 26-Deliverable Automation Suite</span>
            <span className="ml-2 text-text-muted">Zero-Cost · Vol &gt;= 40 · AS &gt;= 6 · 18-Slide Final Report</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-caption font-medium">
            <Link href="/dashboard" className="rounded-sm bg-brand px-3 py-1.5 text-brand-fg">Fleet Command (/dashboard)</Link>
            <Link href="/ingest" className="rounded-sm border border-border bg-surface-2 px-3 py-1.5 text-text">Universal Ingest (/ingest)</Link>
            <Link href="/reports" className="rounded-sm border border-border bg-surface-2 px-3 py-1.5 text-text">Report Center (/reports)</Link>
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-8 shadow-sm">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border bg-canvas px-3 py-1 text-caption text-text/75">
            <Sparkles className="h-3.5 w-3.5 text-brand" />
            <span>Zero-Friction Studio Pipeline · Saved locally in browser</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            Paste any URL to run a complete SEO &amp; GEO Studio audit
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text/70">
            Runs discovery crawl, 580px/920px SERP pixel budgeting (English &amp; Bangla), JSON-LD intelligence, AI crawler &amp;{" "}
            <code className="font-mono text-xs">/llms.txt</code> readiness, and compiles an executive PDF report.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRun();
            }}
            className="mt-6 space-y-3"
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text/50" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://your-website.com"
                  aria-label="Website URL"
                  className="w-full rounded-xl border border-border bg-canvas py-3 pl-10 pr-4 text-sm text-text outline-none transition focus:border-brand"
                />
              </div>
              <button
                type="submit"
                disabled={running}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-medium text-brand-fg transition hover:opacity-90 disabled:opacity-50"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Run Complete Studio Audit</span>
              </button>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-text/70">
              <input
                type="checkbox"
                checked={autoPdf}
                onChange={(e) => setAutoPdf(e.target.checked)}
                className="rounded border-border"
              />
              <span>Auto-generate &amp; download Detailed PDF when finished</span>
            </label>

            {error ? (
              <div role="alert" className="rounded-lg border border-error/30 bg-error-soft px-3 py-2 text-xs font-medium text-error-fg">
                {error}
              </div>
            ) : null}
          </form>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-5">
            <span className="text-xs font-medium text-text/60">Quick-try samples:</span>
            {SAMPLE_URLS.map((sample) => (
              <button
                key={sample.url}
                type="button"
                onClick={() => void handleRun(sample.url)}
                className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-text/85 transition hover:border-brand hover:text-brand"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {recentAudits.length > 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="text-sm font-semibold text-text">Recent Local Audits</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {recentAudits.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSnapshot(item)}
                  className="rounded-xl border border-border bg-canvas p-3.5 text-left transition hover:border-brand"
                >
                  <div className="truncate text-sm font-medium text-text">{item.hostname}</div>
                  <div className="mt-1 text-xs text-text/60">
                    SEO {item.scores.seo} · GEO {item.scores.geo}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Link href="/strategy-matrix" className="rounded-xl border border-border bg-surface p-4 transition hover:border-brand">
            <div className="text-sm font-semibold text-text">Strategy Matrix (78)</div>
            <div className="mt-1 text-xs text-text/65">Interactive keyword &amp; entity templates</div>
          </Link>
          <Link href="/labs" className="rounded-xl border border-border bg-surface p-4 transition hover:border-brand">
            <div className="text-sm font-semibold text-text">Free SEO Tools</div>
            <div className="mt-1 text-xs text-text/65">Meta tags, keyword counter, schema builder</div>
          </Link>
          <Link href="/extension" className="rounded-xl border border-border bg-surface p-4 transition hover:border-brand">
            <div className="text-sm font-semibold text-text">Chrome Extension</div>
            <div className="mt-1 text-xs text-text/65">Live DOM layout &amp; oversized image audit</div>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-4">
      {running ? (
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-text">
              <Loader2 className="h-4 w-4 animate-spin text-brand" />
              <span>Orchestrating Studio Audit for {urlInput}</span>
            </div>
            <span className="font-mono text-xs text-text/60">
              {progressPct}% · {elapsedSec}s
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full bg-brand transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((st) => (
              <div key={st.id} className="rounded-xl border border-border bg-canvas p-3 text-xs">
                <div className="flex items-center justify-between gap-2 font-medium text-text">
                  <span className="truncate">{st.label}</span>
                  {st.status === "completed" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : st.status === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand" />
                  ) : null}
                </div>
                {st.summary ? <div className="mt-1 text-text/60">{st.summary}</div> : null}
              </div>
            ))}
          </div>
          {logs.length > 0 ? (
            <div className="mt-3 rounded-xl border border-border bg-canvas p-3 font-mono text-[11px] text-text/75">
              {logs[logs.length - 1]}
            </div>
          ) : null}
        </div>
      ) : null}

      {activeSnapshot ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
          <div className="text-caption text-text">
            <span className="font-semibold">Universal 26-Deliverable Automation Suite</span>
            <span className="ml-2 text-text-muted">Zero-Cost · Vol &gt;= 40 · AS &gt;= 6 · 18-Slide Final Report</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-caption font-medium">
            <Link href="/dashboard" className="rounded-sm bg-brand px-3 py-1.5 text-brand-fg">Fleet Command (/dashboard)</Link>
            <Link href="/ingest" className="rounded-sm border border-border bg-surface-2 px-3 py-1.5 text-text">Universal Ingest (/ingest)</Link>
            <Link href="/reports" className="rounded-sm border border-border bg-surface-2 px-3 py-1.5 text-text">Report Center (/reports)</Link>
          </div>
        </div>
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-text/60">
                  Unified Master Dashboard · {activeSnapshot.hostname} · {activeSnapshot.latencyMs}ms
                </div>
                <h1 className="mt-1 text-xl font-semibold text-text">{activeSnapshot.url}</h1>
                <div className="mt-1 text-xs text-text/65">
                  Provenance: {(activeSnapshot.provenanceCounts?.measured ?? 0)} Measured ·{" "}
                  {(activeSnapshot.provenanceCounts?.estimated ?? 0)} Estimated ·{" "}
                  {(activeSnapshot.provenanceCounts?.unavailable ?? 0)} Unavailable
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="Agency Brand Name"
                  aria-label="Agency Brand Name"
                  className="rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-text outline-none focus:border-brand"
                />
                <button
                  type="button"
                  onClick={() => triggerExecutivePdfDownload(activeSnapshot)}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-medium text-brand-fg transition hover:opacity-90"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Detailed PDF Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const html = buildExecutivePdfHtml(activeSnapshot);
                    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-seo-geo-report.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs font-medium text-text transition hover:border-brand"
                >
                  <span>HTML Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(activeSnapshot, null, 2)], { type: "application/json" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-audit-data.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs font-medium text-text transition hover:border-brand"
                >
                  <span>Raw JSON</span>
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleRun(activeSnapshot.url)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs font-medium text-text transition hover:border-brand disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Re-Run URL</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-canvas px-4 py-2.5 text-xs font-medium text-text transition hover:border-brand"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Run New URL</span>
                </button>
              </div>
            </div>

            {((activeSnapshot.issues ?? []).some((i) => i.id === "crawl-failed") ||
              (activeSnapshot.content.wordCount === 0 && activeSnapshot.serp.titlePx === 0)) && (
              <div
                role="alert"
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-warning-soft p-4 text-xs text-warning-fg"
              >
                <div className="max-w-2xl">
                  <div className="font-semibold">
                    Incomplete or Stale Snapshot Detected (0 Extracted Words / Title)
                  </div>
                  <p className="mt-0.5">
                    This snapshot returned empty HTML (due to an earlier network timeout, WAF bot challenge, or client-only SPA shell). Click Re-Run Live Crawl to fetch fresh HTML, or inspect rendered DOM HTML in Basic On-Page Audit.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRun(activeSnapshot.url)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 font-semibold text-brand-fg"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-Run Live Crawl
                  </button>
                  <Link
                    href="/tools/quick-audit"
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-3.5 py-2 font-medium text-text"
                  >
                    Open HTML Auditor
                  </Link>
                </div>
              </div>
            )}

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              {[
                {
                  label: "SEO Score",
                  val: activeSnapshot.scores.seo,
                  why: `Title ${activeSnapshot.serp.titlePx}px · Desc ${activeSnapshot.serp.descriptionPx}px · ${activeSnapshot.content.wordCount} words`,
                  fix: activeSnapshot.scores.seo < 100 ? "Fix title/meta pixel budget or expand copy >= 300 words." : "All core on-page checks passed.",
                },
                {
                  label: "GEO / AI Citability",
                  val: activeSnapshot.scores.geo,
                  why: activeSnapshot.geo.llmsTxtFound ? "/llms.txt detected · AI bots allowed" : "/llms.txt missing (404) · AI bots allowed",
                  fix: activeSnapshot.geo.llmsTxtFound ? "Maintain /llms.txt freshness." : "Publish /llms.txt at domain root (+20 pts).",
                },
                {
                  label: "Technical Health",
                  val: activeSnapshot.scores.technical,
                  why: `HTTP 200 · ${activeSnapshot.latencyMs}ms · Live DOM check unavailable`,
                  fix: "Run Chrome Extension for live DOM image & CWV checks.",
                },
                {
                  label: "Schema Coverage",
                  val: activeSnapshot.scores.schema,
                  why: activeSnapshot.schema.detectedTypes.length > 0 ? `Detected: ${activeSnapshot.schema.detectedTypes.join(", ")}` : "0 JSON-LD blocks detected",
                  fix: activeSnapshot.schema.detectedTypes.length > 0 ? "Validate rich result properties." : "Embed recommended JSON-LD block (+55 pts).",
                },
              ].map((sc) => {
                const r = 18;
                const circ = 2 * Math.PI * r;
                const offset = circ - (Math.max(0, Math.min(100, sc.val)) / 100) * circ;
                return (
                  <div
                    key={sc.label}
                    className="flex items-center justify-between rounded-xl border border-border bg-canvas p-4 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="text-xs text-text/60">{sc.label}</div>
                      <div className="mt-1 text-2xl font-semibold text-text">{sc.val}/100</div>
                      <div className="mt-1 text-[11px] text-text/70">{sc.why}</div>
                      <div className="mt-0.5 text-[11px] font-medium text-brand">{sc.fix}</div>
                    </div>
                    <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
                      <circle cx="22" cy="22" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-border" />
                      <circle
                        cx="22"
                        cy="22"
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={circ}
                        strokeDashoffset={offset}
                        className="text-brand transition-all duration-700 ease-out"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Semrush-Style Domain Overview Strip */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">Domain Overview · {activeSnapshot.hostname}</h2>
                <p className="mt-0.5 text-xs text-text/65">
                  Executive summary of domain readiness, content depth, and crawl footprint
                </p>
              </div>
              <span className="rounded-full border border-border bg-canvas px-2.5 py-1 text-[11px] font-medium text-text/75">
                Measured from live crawl
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-border bg-canvas p-4">
                <div className="text-xs text-text/60">Readiness Index</div>
                <div className="mt-1 text-xl font-semibold text-text">
                  {Math.round(
                    (activeSnapshot.scores.seo +
                      activeSnapshot.scores.geo +
                      activeSnapshot.scores.technical +
                      activeSnapshot.scores.schema) /
                      4
                  )}
                  /100
                </div>
                <div className="mt-1 text-[11px] text-text/65">Composite across 4 core pillars</div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4">
                <div className="text-xs text-text/60">Extracted Keywords</div>
                <div className="mt-1 text-xl font-semibold text-text">{(activeSnapshot.content?.topKeywords ?? []).length}</div>
                <div className="mt-1 text-[11px] text-text/65">
                  Top: {activeSnapshot.content?.topKeywords?.[0]?.term ?? "—"}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4">
                <div className="text-xs text-text/60">Content Footprint</div>
                <div className="mt-1 text-xl font-semibold text-text">{activeSnapshot.content.wordCount} words</div>
                <div className="mt-1 text-[11px] text-text/65">~{activeSnapshot.content.readingTimeMin} min read</div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4">
                <div className="text-xs text-text/60">Pages &amp; Issues</div>
                <div className="mt-1 text-xl font-semibold text-text">
                  {(activeSnapshot.crawlRows ?? []).length} pages · {(activeSnapshot.issues ?? []).length} checks
                </div>
                <div className="mt-1 text-[11px] text-text/65">
                  {(activeSnapshot.issues ?? []).filter((i) => i.severity === "critical").length} critical
                </div>
              </div>
            </div>
          </div>

                    {/* Search Everywhere Ecosystem (SEO · AEO · GEO · AIO · SXO) */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">
                  Search Everywhere Ecosystem (SEO · AEO · GEO · AIO · SXO)
                </h2>
                <p className="mt-0.5 text-xs text-text/65">
                  All 5 search &amp; AI discovery pillars mapped from {activeSnapshot.hostname}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Link href="/labs" className="rounded-lg border border-border bg-canvas px-2.5 py-1 hover:border-brand">
                  Free Tools
                </Link>
                <Link href="/strategy-matrix" className="rounded-lg border border-border bg-canvas px-2.5 py-1 hover:border-brand">
                  Strategy Matrix
                </Link>
                <Link href="/ai-visibility" className="rounded-lg border border-border bg-canvas px-2.5 py-1 hover:border-brand">
                  AI Visibility
                </Link>
                <Link href="/crawl" className="rounded-lg border border-border bg-canvas px-2.5 py-1 hover:border-brand">
                  Deep Crawl
                </Link>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                {
                  code: "SEO",
                  q: "Can people find you?",
                  score: activeSnapshot.scores.seo,
                  items: ["Technical health", "On-page optimization", "Topical authority", "Canonical & links"],
                },
                {
                  code: "AEO",
                  q: "Can your content answer?",
                  score: Math.round((activeSnapshot.scores.seo + activeSnapshot.scores.geo) / 2),
                  items: ["Direct answers", "Conversational queries", "Featured snippets", "Question-led content"],
                },
                {
                  code: "GEO",
                  q: "Does AI recommend you?",
                  score: activeSnapshot.scores.geo,
                  items: ["AI citations", "Brand facts", "/llms.txt readiness", "Entity clarity"],
                },
                {
                  code: "AIO",
                  q: "Can AI read your content?",
                  score: activeSnapshot.scores.schema,
                  items: ["AI crawler access", "Machine-readable data", "JSON-LD schema", "Content hierarchy"],
                },
                {
                  code: "SXO",
                  q: "Can users complete goals?",
                  score: activeSnapshot.scores.technical,
                  items: ["Search intent match", "Latency & CWV signals", "Scannable content", "Agent-friendly UX"],
                },
              ].map((pillar) => (
                <button
                  key={pillar.code}
                  type="button"
                  onClick={() => setSelectedPillar((prev) => (prev === pillar.code ? null : pillar.code))}
                  className={`flex flex-col justify-between overflow-hidden rounded-xl border p-4 text-left transition-all duration-200 ease-out hover:shadow-sm ${
                    selectedPillar === pillar.code
                      ? "border-brand bg-canvas ring-1 ring-brand"
                      : "border-border bg-canvas hover:border-brand/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold tracking-wide text-brand">{pillar.code}</span>
                    <span className="font-mono text-xs font-semibold text-text">{pillar.score}/100</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-brand transition-all duration-700 ease-out"
                      style={{ width: `${Math.max(0, Math.min(100, pillar.score))}%` }}
                    />
                  </div>
                  <div className="mt-2 text-[11px] font-medium text-text/80">{pillar.q}</div>
                  <ul className="mt-2 space-y-1 text-[11px] text-text/65">
                    {pillar.items.map((it) => (
                      <li key={it}>• {it}</li>
                    ))}
                  </ul>
                  <div className="mt-2.5 text-[10px] font-medium text-brand">
                    {selectedPillar === pillar.code ? "Hide fix details ↑" : "Click for why & fix →"}
                  </div>
                </button>
              ))}
            </div>
            {selectedPillar ? (
              <div className="mt-4 rounded-xl border border-brand/40 bg-canvas p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-text">
                    {selectedPillar} Score Breakdown &amp; Recommended Fix
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPillar(null)}
                    className="text-[11px] text-text/60 hover:text-text"
                  >
                    Close
                  </button>
                </div>
                <p className="mt-1.5 text-text/80">
                  {selectedPillar === "SEO"
                    ? `Title ${activeSnapshot.serp.titlePx}px/580px · Meta ${activeSnapshot.serp.descriptionPx}px/920px · ${activeSnapshot.content.wordCount} words.`
                    : selectedPillar === "AEO"
                      ? `Average of SEO (${activeSnapshot.scores.seo}) and GEO (${activeSnapshot.scores.geo}). Improve lead-paragraph direct answers and FAQ schema.`
                      : selectedPillar === "GEO"
                        ? `${activeSnapshot.geo.llmsTxtFound ? "/llms.txt detected" : "/llms.txt missing (404)"} · AI crawlers allowed. Publish /llms.txt at root (+20 pts).`
                        : selectedPillar === "AIO"
                          ? `${activeSnapshot.schema.detectedTypes.length} JSON-LD schema block(s) detected. Embed structured JSON-LD in <head> (+55 pts).`
                          : `HTTP 200 · ${activeSnapshot.latencyMs}ms latency. Live DOM renderedWidth & CWV require the Chrome Extension.`}
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <h2 className="text-sm font-semibold text-text">Google SERP Preview (580px / 920px)</h2>
              <div
                className={`mt-4 rounded-xl border border-border bg-canvas p-4 ${
                  activeSnapshot.serp.isBangla ? "font-[var(--font-bengali)] leading-relaxed" : ""
                }`}
              >
                <div className="text-xs text-text/60">{activeSnapshot.serp.canonical}</div>
                <div className="mt-1 text-base font-medium text-blue-600 dark:text-blue-400">
                  {activeSnapshot.serp.title}
                </div>
                <div className="mt-1 text-xs text-text/80">{activeSnapshot.serp.description}</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text/65">
                <div className="flex flex-wrap gap-3">
                  <span>Title: {activeSnapshot.serp.titlePx}px / 580px</span>
                  <span>Description: {activeSnapshot.serp.descriptionPx}px / 920px</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const tags = `<title>${activeSnapshot.serp.recommendedTitle}</title>\n<meta name="description" content="${activeSnapshot.serp.recommendedDescription}" />`;
                    void navigator.clipboard?.writeText(tags);
                  }}
                  className="rounded-lg border border-border bg-canvas px-2.5 py-1 text-[11px] font-medium text-brand hover:border-brand"
                >
                  Copy Optimized Meta Tags
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-6">
              <h2 className="text-sm font-semibold text-text">GEO &amp; AI Crawler Readiness</h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {activeSnapshot.geo.crawlers.map((c) => (
                  <div key={c.bot} className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2 text-xs">
                    <span className="font-mono text-text">{c.bot}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">{c.status}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-text/75">
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Auto-Generated /llms.txt Blueprint</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard?.writeText(activeSnapshot.geo.llmsTxtDraft)}
                    className="rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] text-brand hover:border-brand"
                  >
                    Copy /llms.txt
                  </button>
                </div>
                <pre className="max-h-32 overflow-auto rounded-xl border border-border bg-canvas p-3 font-mono text-[11px] text-text/80">
                  {activeSnapshot.geo.llmsTxtDraft}
                </pre>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-text">Prioritized Issues &amp; Fix Explorer</h2>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "critical", "warning", "passed", "unavailable"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setIssueFilter(f)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                      issueFilter === f
                        ? "bg-brand text-brand-fg"
                        : "border border-border bg-canvas text-text/75"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3">
              <input
                type="search"
                value={issueSearch}
                onChange={(e) => setIssueSearch(e.target.value)}
                placeholder="Filter audit checks by title, category, or fix..."
                aria-label="Filter audit checks"
                className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs text-text outline-none focus:border-brand"
              />
            </div>
            <div className="mt-4 space-y-2.5">
              {(() => {
                const filteredIssues = activeSnapshot.issues.filter((i) => {
                  const matchesSev = issueFilter === "all" || i.severity === issueFilter;
                  const q = issueSearch.trim().toLowerCase();
                  const matchesQuery =
                    !q ||
                    i.title.toLowerCase().includes(q) ||
                    i.category.toLowerCase().includes(q) ||
                    i.fix.toLowerCase().includes(q);
                  return matchesSev && matchesQuery;
                });
                if (filteredIssues.length === 0) {
                  return (
                    <div className="rounded-xl border border-border bg-canvas p-6 text-center text-xs text-text/70">
                      No audit checks match the current filter. Reset severity or search query to view all checks.
                    </div>
                  );
                }
                return filteredIssues.map((issue) => (
                  <div key={issue.id} className="rounded-xl border border-border bg-canvas p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-text">{issue.title}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] capitalize text-text/75">
                          {issue.severity} · {issue.category} · {issue.provenance}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(issue.fix);
                          setCopiedFixId(issue.id);
                          setTimeout(() => setCopiedFixId(null), 1500);
                        }}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-text hover:border-brand"
                      >
                        {copiedFixId === issue.id ? "Copied Fix" : "Copy Fix"}
                      </button>
                    </div>
                    <div className="mt-1 text-text/70">Measured: {issue.measured}</div>
                    <div className="mt-1 text-text/85">Actionable Fix: {issue.fix}</div>
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* Structured Data (JSON-LD) & Content / Keywords */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Structured Data (JSON-LD)</h2>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text/75">
                    {activeSnapshot.schema.detectedTypes.length > 0
                      ? activeSnapshot.schema.detectedTypes.join(", ")
                      : "None detected"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeSnapshot.schema.recommendedJsonLd);
                      setCopiedJsonLd(true);
                      setTimeout(() => setCopiedJsonLd(false), 1500);
                    }}
                    className="rounded-lg border border-border bg-canvas px-2.5 py-1 text-[11px] font-medium text-text hover:border-brand"
                  >
                    {copiedJsonLd ? "Copied" : "Copy JSON-LD"}
                  </button>
                </div>
              </div>
              <pre className="mt-3 max-h-56 overflow-auto rounded-xl border border-border bg-canvas p-3 font-mono text-[11px] text-text/80">
                {activeSnapshot.schema.recommendedJsonLd}
              </pre>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Content &amp; Top Keywords</h2>
                <span className="text-xs text-text/65">
                  {activeSnapshot.content.wordCount} words · ~{activeSnapshot.content.readingTimeMin} min read
                </span>
              </div>
              <div className="mt-3 max-h-56 overflow-auto rounded-xl border border-border bg-canvas">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface/60 text-text/70">
                    <tr>
                      <th className="px-3 py-2 font-medium">Keyword</th>
                      <th className="px-3 py-2 font-medium">Count</th>
                      <th className="px-3 py-2 font-medium">Density</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(activeSnapshot.content?.topKeywords ?? []).slice(0, 10).map((kw) => (
                      <tr key={kw.term}>
                        <td className="px-3 py-1.5 font-medium text-text">{kw.term}</td>
                        <td className="px-3 py-1.5 font-mono text-text/75">{kw.count}</td>
                        <td className="px-3 py-1.5 font-mono text-text/75">{kw.densityPct.toFixed(2)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Complete Site Audit Sections (Headings, Images, Duplicate Content, Sitemap, Local SEO) */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="text-sm font-semibold text-text">
              SEO Studio Audits — Complete Breakdown
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Headings (H1–H6)</div>
                <div className="mt-1 text-text/75">
                  Primary H1: {activeSnapshot.serp.h1 || "(missing)"}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Images &amp; Alt Text</div>
                <div className="mt-1 text-text/75">
                  {(activeSnapshot.issues ?? []).find((i) => i.id === "img-alt-missing")?.measured ?? "All checked images have alt text"}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Duplicate Content &amp; Thin Pages</div>
                <div className="mt-1 text-text/75">
                  {(activeSnapshot.crawlRows ?? []).filter((r) => r.wordCount < 300).length} thin page(s) across {(activeSnapshot.crawlRows ?? []).length} crawled
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">XML Sitemap &amp; /llms.txt</div>
                <div className="mt-1 text-text/75">
                  /llms.txt: {activeSnapshot.geo.llmsTxtFound ? "Detected" : "Not found (draft ready)"}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Local SEO &amp; Entity</div>
                <div className="mt-1 text-text/75">
                  Brand: {activeSnapshot.content.variables.brand} · City: {activeSnapshot.content.variables.cityName}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Saved Keywords</div>
                <div className="mt-1 text-text/75">
                  {(activeSnapshot.content?.topKeywords ?? []).length} top keywords extracted ({activeSnapshot.content.wordCount} total words)
                </div>
              </div>
            </div>
          </div>

          {/* Complete Studio Tool Suite */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <h2 className="text-sm font-semibold text-text">Complete Studio Tool Suite</h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {[
                { href: "/audit", name: "Technical Audit", desc: "Full on-page & header diagnostics" },
                { href: "/keywords", name: "Keyword Research", desc: "Search intent & entity terms" },
                { href: "/content", name: "Content & Readability", desc: "Word count, headings & n-grams" },
                { href: "/geo", name: "GEO & /llms.txt", desc: "AI crawler & citability checks" },
                { href: "/ai-visibility", name: "AI Visibility", desc: "LLM citation & mention tracking" },
                { href: "/search-console", name: "Search Console", desc: "GSC CSV performance analysis" },
                { href: "/crawl", name: "Site Crawler", desc: "Multi-page internal link graph" },
                { href: "/strategy-matrix", name: "Strategy Matrix (78)", desc: "Vertical keyword templates" },
                { href: "/labs", name: "Free SEO Tools", desc: "Meta, schema & keyword counter" },
                { href: "/reports", name: "Executive Reports", desc: "PDF, HTML, CSV & PPTX exports" },
                { href: "/extension", name: "Chrome Extension", desc: "Live DOM & layout audits" },
                { href: "/operator", name: "Operator Console", desc: "Workspace & task runs" },
              ].map((tool) => (
                <Link
                  key={tool.href}
                  href={tool.href}
                  className="rounded-xl border border-border bg-canvas p-3 text-xs transition hover:border-brand"
                >
                  <div className="font-semibold text-text">{tool.name}</div>
                  <div className="mt-0.5 text-text/65">{tool.desc}</div>
                </Link>
              ))}
            </div>
          </div>

          {/* Live Core Web Vitals (Google PageSpeed Insights v5) */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">Live Core Web Vitals (PageSpeed Insights)</h2>
                <p className="mt-0.5 text-xs text-text/65">
                  Real Mobile &amp; Desktop LCP, CLS, FCP, and TTFB from Google PSI v5
                </p>
              </div>
              <button
                type="button"
                disabled={psiLoading}
                onClick={async () => {
                  setPsiLoading(true);
                  try {
                    const res = await fetch("/api/audit/live", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ url: activeSnapshot.url, includePsi: true }),
                    });
                    if (res.ok) {
                      const data = (await res.json()) as { psi?: UnifiedAuditSnapshot["psi"] };
                      if (data.psi) {
                        setActiveSnapshot({ ...activeSnapshot, psi: data.psi });
                      }
                    }
                  } finally {
                    setPsiLoading(false);
                  }
                }}
                className="rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-brand-fg transition hover:opacity-90 disabled:opacity-50"
              >
                {psiLoading ? "Measuring CWV..." : "Fetch Live CWV (PSI)"}
              </button>
            </div>
            {activeSnapshot.psi ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {(["mobile", "desktop"] as const).map((strat) => {
                  const m = activeSnapshot.psi?.[strat];
                  return (
                    <div key={strat} className="rounded-xl border border-border bg-canvas p-4 text-xs">
                      <div className="flex items-center justify-between font-semibold capitalize text-text">
                        <span>{strat}</span>
                        <span className="font-mono text-brand">
                          {m?.available ? `${m.performanceScore ?? 0}/100` : "Unavailable"}
                        </span>
                      </div>
                      {m?.available ? (
                        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] text-text/75">
                          <span>LCP: {m.lcp}</span>
                          <span>CLS: {m.cls}</span>
                          <span>FCP: {m.fcp}</span>
                          <span>TTFB: {m.ttfb}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

                    {/* Security & HTTP Headers Audit */}
          {activeSnapshot.securityHeaders && activeSnapshot.securityHeaders.length > 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Security &amp; HTTP Headers</h2>
                <span className="text-xs text-text/65">
                  {activeSnapshot.securityHeaders.filter((h) => h.present).length}/
                  {activeSnapshot.securityHeaders.length} headers present
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {activeSnapshot.securityHeaders.map((h) => (
                  <div key={h.name} className="rounded-xl border border-border bg-canvas p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-text">{h.name}</span>
                      <span className={h.present ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
                        {h.present ? "Present" : "Missing"}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-text/65">{h.value}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Headings (H1-H6) & Social Card Preview */}
          <div className="grid gap-6 lg:grid-cols-2">
            {activeSnapshot.headings && activeSnapshot.headings.length > 0 ? (
              <div className="rounded-2xl border border-border bg-surface p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-text">Heading Hierarchy (H1–H6)</h2>
                  <span className="text-xs text-text/65">{activeSnapshot.headings.length} headings</span>
                </div>
                <div className="mt-3 max-h-56 space-y-1.5 overflow-auto rounded-xl border border-border bg-canvas p-3 text-xs">
                  {activeSnapshot.headings.map((h, idx) => (
                    <div key={`${h.level}-${idx}`} className="flex items-center gap-2" style={{ paddingLeft: `${(h.level - 1) * 10}px` }}>
                      <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand">
                        H{h.level}
                      </span>
                      <span className="truncate text-text/85">{h.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {activeSnapshot.social ? (
              <div className="rounded-2xl border border-border bg-surface p-6">
                <h2 className="text-sm font-semibold text-text">OpenGraph &amp; Twitter/X Social Preview</h2>
                <div className="mt-3 rounded-xl border border-border bg-canvas p-4 text-xs">
                  <div className="font-semibold text-text">
                    {activeSnapshot.social.ogTitle || activeSnapshot.serp.title || "(missing og:title)"}
                  </div>
                  <div className="mt-1 text-text/75">
                    {activeSnapshot.social.ogDescription || activeSnapshot.serp.description || "(missing og:description)"}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-text/60">
                    <span>og:image: {activeSnapshot.social.ogImage ? "Present" : "Missing"}</span>
                    <span>·</span>
                    <span>twitter:card: {activeSnapshot.social.twitterCard || "Missing"}</span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Verified Links & Broken/Redirect Table */}
          {activeSnapshot.verifiedLinks && activeSnapshot.verifiedLinks.length > 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Verified Links &amp; Status Codes</h2>
                <span className="text-xs text-text/65">
                  {activeSnapshot.verifiedLinks.filter((l) => l.status >= 400 || l.status === 0).length} broken/unreachable
                </span>
              </div>
              <div className="mt-3 max-h-56 overflow-auto rounded-xl border border-border bg-canvas">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-surface/60 text-text/70">
                    <tr>
                      <th className="px-3 py-2 font-medium">URL</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeSnapshot.verifiedLinks.map((l) => (
                      <tr key={l.href}>
                        <td className="max-w-[280px] truncate px-3 py-1.5 font-mono text-text/85">{l.href}</td>
                        <td className="px-3 py-1.5 text-text/70">{l.isInternal ? "Internal" : "External"}</td>
                        <td className="px-3 py-1.5 font-mono text-text">{l.status || "ERR"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Multi-Page Crawl Snapshot Table */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">Multi-Page Crawl Snapshot</h2>
              <span className="text-xs text-text/65">{(activeSnapshot.crawlRows ?? []).length} pages crawled</span>
            </div>
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-canvas">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface/60 text-text/70">
                  <tr>
                    <th className="px-3 py-2 font-medium">URL</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Title</th>
                    <th className="px-3 py-2 font-medium">Words</th>
                    <th className="px-3 py-2 font-medium">Issues</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(activeSnapshot.crawlRows ?? []).map((row) => (
                    <tr key={row.url}>
                      <td className="max-w-[220px] truncate px-3 py-2 font-mono text-text/85">{row.url}</td>
                      <td className="px-3 py-2 font-mono text-text">{row.status}</td>
                      <td className="max-w-[240px] truncate px-3 py-2 text-text/80">{row.title}</td>
                      <td className="px-3 py-2 font-mono text-text/75">{row.wordCount}</td>
                      <td className="px-3 py-2 font-mono text-text/75">{row.issueCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {/* Competitor Comparison & Rank Intelligence */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">Competitor Gap &amp; Rank Intelligence</h2>
                <p className="mt-0.5 text-xs text-text/65">
                  Compare {activeSnapshot.hostname} side-by-side against any live competitor URL
                </p>
              </div>
              <Link
                href="/search-console"
                className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-text hover:border-brand"
              >
                Open Rank Tracker (GSC)
              </Link>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const norm = normalizeTargetUrl(compUrl);
                if (!norm) return;
                setCompLoading(true);
                try {
                  const res = await fetch("/api/studio-crawl", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: norm }),
                  });
                  if (res.ok && (res.headers.get("content-type") ?? "").includes("application/json")) {
                    const d = (await res.json()) as {
                      finalUrl?: string;
                      llmsTxtFound?: boolean;
                      parsed?: { title?: string; fullText?: string };
                    };
                    const wc = d.parsed?.fullText ? d.parsed.fullText.trim().split(/\s+/).length : 0;
                    const tLen = (d.parsed?.title ?? "").length * 8;
                    setCompResult({
                      url: d.finalUrl ?? norm,
                      seo: d.parsed?.title ? (wc >= 300 ? 90 : 72) : 50,
                      geo: d.llmsTxtFound ? 88 : 68,
                      words: wc,
                      titlePx: tLen,
                    });
                  }
                } finally {
                  setCompLoading(false);
                }
              }}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={compUrl}
                onChange={(e) => setCompUrl(e.target.value)}
                placeholder="https://competitor.com"
                className="flex-1 rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs text-text outline-none focus:border-brand"
              />
              <button
                type="submit"
                disabled={compLoading}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-medium text-brand-fg transition hover:opacity-90 disabled:opacity-50"
              >
                {compLoading ? "Crawling Competitor..." : "Compare Live"}
              </button>
            </form>
            {compResult ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-canvas p-3.5 text-xs">
                  <div className="font-semibold text-text">Your Site: {activeSnapshot.hostname}</div>
                  <div className="mt-1 text-text/75">
                    SEO {activeSnapshot.scores.seo}/100 · GEO {activeSnapshot.scores.geo}/100 · {activeSnapshot.content.wordCount} words
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-canvas p-3.5 text-xs">
                  <div className="truncate font-semibold text-brand">Competitor: {compResult.url}</div>
                  <div className="mt-1 text-text/75">
                    SEO {compResult.seo}/100 · GEO {compResult.geo}/100 · {compResult.words} words
                  </div>
                </div>
              </div>
            ) : null}
          </div>

                    {/* Upcoming Next-Gen SEO & GEO Capabilities */}
          <div className="rounded-xl border border-border bg-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">Upcoming · Next-Gen SEO &amp; GEO Lab</h2>
                <p className="mt-0.5 text-xs text-text/65">
                  Experimental capabilities queued for upcoming Studio releases
                </p>
              </div>
              <span className="rounded-md border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] text-text/75">
                Roadmap
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                {
                  title: "AI Citation Share-of-Voice",
                  desc: "Track how often ChatGPT, Perplexity, and Claude cite your domain vs. competitors.",
                  tag: "GEO",
                  href: "/ai-visibility",
                },
                {
                  title: "Auto-Schema GitHub PR Bot",
                  desc: "Open ready-to-merge PRs with validated JSON-LD and /llms.txt directly to your repo.",
                  tag: "AIO",
                  href: "/operator",
                },
                {
                  title: "Live CrUX & CWV Field Stream",
                  desc: "Continuous LCP, INP, and CLS field telemetry paired with DOM element attribution.",
                  tag: "SXO",
                  href: "/extension",
                },
              ].map((item) => (
                <Link
                  key={item.title}
                  href={item.href}
                  className="rounded-lg border border-border bg-canvas p-4 text-xs transition hover:border-brand"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text">{item.title}</span>
                    <span className="font-mono text-[10px] text-brand">{item.tag}</span>
                  </div>
                  <p className="mt-1.5 text-text/70">{item.desc}</p>
                  <div className="mt-2 text-[10px] font-medium text-brand">Open module →</div>
                </Link>
              ))}
            </div>
          </div>

          {/* Audit History & AI Citation Share-of-Voice (v3.5.0) */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">
                  Audit History &amp; AI Citation Share-of-Voice
                </h2>
                <p className="mt-0.5 text-xs text-text/65">
                  Recent local audit snapshots &amp; AI engine eligibility for {activeSnapshot.hostname}
                </p>
              </div>
              <span className="rounded-full border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] text-brand">
                v3.5.0
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">Recent Audit History ({recentAudits.length})</div>
                <div className="mt-2 space-y-1.5">
                  {recentAudits.slice(0, 4).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSnapshot(item)}
                      className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5 text-left hover:border-brand"
                    >
                      <span className="truncate font-medium text-text">{item.hostname}</span>
                      <span className="font-mono text-[11px] text-text/70">
                        SEO {item.scores.seo} · GEO {item.scores.geo}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                <div className="font-semibold text-text">AI Citation Eligibility</div>
                <div className="mt-2 space-y-1.5">
                  {activeSnapshot.geo.crawlers.map((c) => (
                    <div
                      key={c.bot}
                      className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5"
                    >
                      <span className="font-mono text-text">{c.bot}</span>
                      <span className="text-[11px] font-medium text-brand">
                        {c.status} · {activeSnapshot.geo.llmsTxtFound ? "llms.txt ready" : "no llms.txt"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

                    {/* Reporting & Exports (At the bottom, clickable) */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-text">Reporting &amp; Exports</h2>
                <p className="mt-0.5 text-xs text-text/65">
                  White-label agency brand &amp; export complete audit findings for {activeSnapshot.hostname}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerExecutivePdfDownload(activeSnapshot)}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-medium text-brand-fg transition hover:opacity-90"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Detailed PDF Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const html = buildExecutivePdfHtml(activeSnapshot);
                    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-seo-geo-report.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-text transition hover:border-brand"
                >
                  Standalone HTML
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify(activeSnapshot, null, 2)], { type: "application/json" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-audit-data.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-text transition hover:border-brand"
                >
                  Raw JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const bundle = [
                      `<!-- 1. Paste inside <head> of ${activeSnapshot.hostname} -->`,
                      `<script type="application/ld+json">`,
                      activeSnapshot.schema.recommendedJsonLd,
                      `</script>`,
                      ``,
                      `<!-- 2. Save as ${activeSnapshot.url.replace(/\/$/, "")}/llms.txt -->`,
                      activeSnapshot.geo.llmsTxtDraft,
                    ].join("\n");
                    const blob = new Blob([bundle], { type: "text/plain;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-seo-geo-fix-bundle.txt`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-brand transition hover:border-brand"
                >
                  Download Fix Bundle (v3.6.0)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const topFix = (activeSnapshot.issues ?? []).find(
                      (i) => i.severity === "critical" || i.severity === "warning"
                    );
                    const summary = [
                      `# SEO & GEO Executive Summary — ${activeSnapshot.hostname}`,
                      `URL: ${activeSnapshot.url}`,
                      `SEO: ${activeSnapshot.scores.seo}/100 | GEO: ${activeSnapshot.scores.geo}/100 | Technical: ${activeSnapshot.scores.technical}/100 | Schema: ${activeSnapshot.scores.schema}/100`,
                      `Words: ${activeSnapshot.content.wordCount} | Pages Crawled: ${(activeSnapshot.crawlRows ?? []).length}`,
                      topFix ? `Top Priority Fix: ${topFix.title} — ${topFix.fix}` : "No critical issues detected.",
                    ].join("\n");
                    void navigator.clipboard?.writeText(summary);
                  }}
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-text transition hover:border-brand"
                >
                  Copy Executive Summary (v3.7.0)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rows = [
                      ["Type", "Category/Status", "Title/URL", "Measured/Words", "Fix/Issues"],
                      ...(activeSnapshot.issues ?? []).map((i) => [
                        "Issue",
                        `${i.severity}/${i.category}`,
                        i.title,
                        i.measured,
                        i.fix,
                      ]),
                      ...(activeSnapshot.crawlRows ?? []).map((r) => [
                        "Page",
                        String(r.status),
                        r.url,
                        `${r.wordCount} words`,
                        `${r.issueCount} issues`,
                      ]),
                    ];
                    const csv = rows
                      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
                      .join("\n");
                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${activeSnapshot.hostname}-seo-audit.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-text transition hover:border-brand"
                >
                  Export CSV (v3.8.0)
                </button>
                <Link
                  href="/reports"
                  className="rounded-xl border border-border bg-canvas px-3.5 py-2 text-xs font-medium text-text transition hover:border-brand"
                >
                  All Reports (PPTX / CSV)
                </Link>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
