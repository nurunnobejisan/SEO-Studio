"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Globe,
  HelpCircle,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
  ProvenanceBadge,
  ScoreRing,
} from "@/components/data/index";
import {
  CountUp,
  Reveal,
  SignalPulse,
  Spotlight,
  Stagger,
  StaggerItem,
} from "@/components/motion";
import { CrawlPulseScene } from "@/components/motion/TelemetryScenes";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  toast,
} from "@/components/ui/index";
import type {
  SearchEverywherePillar,
  SearchEverywhereReport,
  SearchEverywhereSignal,
  SignalStatus,
} from "@/core/search-everywhere/types";
import { apiErrorMessage } from "@/lib/api";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

const PILLAR_BLUEPRINTS: Array<{
  id: SearchEverywherePillar["id"];
  code: SearchEverywherePillar["code"];
  title: string;
  question: string;
  icon: React.ComponentType<{ className?: string }>;
  signals: string[];
}> = [
  {
    id: "seo",
    code: "SEO",
    title: "Search Engine Optimization",
    question: "Can people find you?",
    icon: Search,
    signals: [
      "Technical health",
      "On-page optimization",
      "Topical authority",
      "Original research",
      "Backlinks & mentions",
    ],
  },
  {
    id: "aeo",
    code: "AEO",
    title: "Answer Engine Optimization",
    question: "Can your content answer the question?",
    icon: HelpCircle,
    signals: [
      "Direct answers",
      "Conversational queries",
      "Intent-based questions",
      "Featured snippets",
      "Question-led content",
    ],
  },
  {
    id: "geo",
    code: "GEO",
    title: "Generative Engine Optimization",
    question: "Does AI recommend you?",
    icon: Sparkles,
    signals: [
      "AI citations",
      "Trusted brand mentions",
      "Reviews & credibility",
      "Social & community content",
      "Consistent brand facts",
    ],
  },
  {
    id: "aio",
    code: "AIO",
    title: "AI Readability & Optimization",
    question: "Can AI read your content?",
    icon: ShieldCheck,
    signals: [
      "AI crawler access",
      "Machine-readable content",
      "Structured data",
      "Clear content hierarchy",
      "AI retrieval eligibility",
    ],
  },
  {
    id: "sxo",
    code: "SXO",
    title: "Search Experience Optimization",
    question: "Can users complete their goals?",
    icon: UserCheck,
    signals: [
      "Search intent alignment",
      "Core Web Vitals",
      "Contextual social proof",
      "Agent-friendly experiences",
      "Scannable content",
    ],
  },
];

function statusUi(status: SignalStatus) {
  if (status === "pass") {
    return {
      variant: "success" as const,
      dotClass: "bg-success",
      textClass: "text-success-fg",
      icon: CheckCircle2,
      label: "Pass",
    };
  }
  if (status === "warning") {
    return {
      variant: "warning" as const,
      dotClass: "bg-warning",
      textClass: "text-warning-fg",
      icon: AlertTriangle,
      label: "Needs work",
    };
  }
  if (status === "fail") {
    return {
      variant: "error" as const,
      dotClass: "bg-error",
      textClass: "text-error-fg",
      icon: AlertCircle,
      label: "Critical",
    };
  }
  return {
    variant: "neutral" as const,
    dotClass: "bg-text-subtle",
    textClass: "text-text-muted",
    icon: Globe,
    label: "Unavailable",
  };
}

export function SearchEverywhereClient() {
  const prefersReduced = useReducedMotion();
  const { activeProperty } = useWorkspace();

  const [targetUrl, setTargetUrl] = React.useState(activeProperty.url || "");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<SearchEverywhereReport | null>(null);

  const [selectedPillarId, setSelectedPillarId] = React.useState<SearchEverywherePillar["id"]>("seo");
  const [selectedSignalId, setSelectedSignalId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (activeProperty.url && !targetUrl) {
      setTargetUrl(activeProperty.url);
    }
  }, [activeProperty.url, targetUrl]);

  async function runEcosystemAudit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = targetUrl.trim();
    if (!cleaned) {
      setError("Enter any website URL (for example https://example.com or domain.com).");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/search-everywhere", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleaned }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: unknown;
        report?: SearchEverywhereReport;
      };
      if (!res.ok || !json.report) {
        throw new Error(apiErrorMessage(json) || "Could not complete Search Everywhere audit.");
      }
      setReport(json.report);
      setSelectedSignalId(json.report.pillars[0]?.signals[0]?.id ?? null);
      toast.success(
        `Audited ${json.report.domain} (${json.report.verticalLabel}) across 25 signals`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function exportJson() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `search-everywhere-${report.domain}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportMarkdown() {
    if (!report) return;
    const lines = [
      `# Search Everywhere Ecosystem Report — ${report.domain}`,
      `URL: ${report.targetUrl}`,
      `Detected Website Type: ${report.verticalLabel}`,
      `Composite Score: ${report.overallScore}/100`,
      "",
      ...report.pillars.flatMap((p) => [
        `## ${p.code}: ${p.question} (${p.score}/100)`,
        ...p.signals.map(
          (s) =>
            `- **${s.label}** [${s.score ?? "N/A"}/100 · ${s.provenance}]: ${s.evidence} _Action:_ ${s.remediation}`
        ),
        "",
      ]),
    ].join("\n");
    const blob = new Blob([lines], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `search-everywhere-${report.domain}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activePillar = React.useMemo(() => {
    if (!report) return null;
    return report.pillars.find((p) => p.id === selectedPillarId) ?? report.pillars[0] ?? null;
  }, [report, selectedPillarId]);

  const activeSignal: SearchEverywhereSignal | null = React.useMemo(() => {
    if (!activePillar) return null;
    if (selectedSignalId) {
      const found = activePillar.signals.find((s) => s.id === selectedSignalId);
      if (found) return found;
    }
    return activePillar.signals[0] ?? null;
  }, [activePillar, selectedSignalId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Search Everywhere Ecosystem"
        description="Universal SEO, AEO, GEO, AIO, and SXO audit for any website from a single URL."
        meta={
          report ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">{report.verticalLabel}</Badge>
              <Badge variant="neutral" className="gap-1.5 font-mono text-caption">
                <SignalPulse tone="success" />
                <span>{report.domain}</span>
              </Badge>
            </div>
          ) : undefined
        }
        secondaryActions={
          report
            ? [
                {
                  label: "Export Markdown",
                  onClick: exportMarkdown,
                  icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  label: "Export JSON",
                  onClick: exportJson,
                  icon: <FileJson className="h-3.5 w-3.5" aria-hidden="true" />,
                },
              ]
            : undefined
        }
      />

      {/* Universal URL Input Bar */}
      <Reveal>
        <Card className="glass-surface overflow-hidden">
          <Spotlight className="p-4 md:p-5">
            <form onSubmit={runEcosystemAudit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Input
                  label="Website URL (works automatically for any industry)"
                  placeholder="https://example.com or domain.com"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  disabled={loading}
                  aria-label="Website URL"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                loading={loading}
                icon={
                  loading ? (
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )
                }
                className="shrink-0"
              >
                {loading ? "Analyzing 5 pillars..." : "Audit Website"}
              </Button>
            </form>
          </Spotlight>
        </Card>
      </Reveal>

      {error && (
        <InlineAlert
          variant="error"
          title="Ecosystem audit failed"
          description={error}
        />
      )}

      {loading && (
        <CrawlPulseScene
          active
          label={`Evaluating SEO, AEO, GEO, AIO & SXO signals on ${targetUrl}...`}
          sublabel="Checking technical health, question-led structure, robots.txt AI crawlers, llms.txt, JSON-LD, and Core Web Vitals"
        />
      )}

      {/* 5-Pillar Visual Constellation Diagram (mirrors user's Search Everywhere Ecosystem map) */}
      <Reveal delay={0.06}>
        <Card className="glass-surface overflow-hidden p-4 md:p-6">
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* Left Hub Node */}
            <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface/90 p-5 text-center shadow-panel lg:col-span-3 lg:sticky lg:top-20">
              <Badge variant="neutral" className="mb-3 gap-1.5">
                <SignalPulse tone={report ? "success" : "brand"} />
                <span>Ecosystem Score</span>
              </Badge>

              <ScoreRing
                score={report ? report.overallScore : null}
                label="Search Everywhere"
                subtitle={
                  report
                    ? `${report.verticalLabel} • 25 signals`
                    : "Enter any URL above"
                }
              />

              <p className="mt-3 text-caption leading-relaxed text-text-muted">
                Five interconnected disciplines governing traditional rankings, AI answer selection, and user task completion.
              </p>
            </div>

            {/* Right: 5 Pillars x 5 Sub-Signals Interactive Tree */}
            <Stagger className="space-y-3 lg:col-span-9">
              {PILLAR_BLUEPRINTS.map((bp, pIdx) => {
                const livePillar = report?.pillars.find((p) => p.id === bp.id);
                const Icon = bp.icon;
                const isSelected = selectedPillarId === bp.id;
                const pStatus = livePillar ? statusUi(livePillar.status) : null;

                return (
                  <StaggerItem key={bp.id} index={pIdx}>
                    <div
                      onClick={() => {
                        setSelectedPillarId(bp.id);
                        setSelectedSignalId(livePillar?.signals[0]?.id ?? null);
                      }}
                      className={cn(
                        "cursor-pointer rounded-lg border p-3.5 transition-all duration-component",
                        isSelected
                          ? "border-brand/60 bg-brand-soft/20 shadow-glow"
                          : "border-border bg-surface/85 hover:border-border-strong"
                      )}
                    >
                      <div className="grid items-center gap-4 md:grid-cols-12">
                        {/* Pillar Core Card (Center column of tree) */}
                        <div className="space-y-1 md:col-span-5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-brand-soft text-brand">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="font-display text-heading font-semibold text-text">
                                {bp.code}
                              </span>
                            </div>
                            {livePillar && pStatus ? (
                              <div className="flex items-center gap-1.5">
                                <span className="nums font-display text-body font-semibold text-text">
                                  <CountUp value={livePillar.score} />%
                                </span>
                                <Badge variant={pStatus.variant}>{pStatus.label}</Badge>
                              </div>
                            ) : (
                              <Badge variant="outline">Standby</Badge>
                            )}
                          </div>
                          <p className="text-caption font-medium text-text">{bp.question}</p>
                          <p className="text-[11px] text-text-muted">{bp.title}</p>
                        </div>

                        {/* Animated Branch Connector Indicator */}
                        <div className="hidden items-center justify-center md:col-span-1 md:flex" aria-hidden="true">
                          <svg viewBox="0 0 36 24" className="h-6 w-9 overflow-visible">
                            <path
                              d="M 0 12 C 16 12, 18 12, 36 12"
                              fill="none"
                              stroke={isSelected ? "rgb(var(--brand))" : "rgb(var(--border-strong))"}
                              strokeWidth={isSelected ? "2" : "1.5"}
                              strokeDasharray={isSelected ? "4 4" : undefined}
                            >
                              {isSelected && !prefersReduced && (
                                <animate
                                  attributeName="stroke-dashoffset"
                                  from="16"
                                  to="0"
                                  dur="1.2s"
                                  repeatCount="indefinite"
                                />
                              )}
                            </path>
                            <circle
                              cx="33"
                              cy="12"
                              r="2.5"
                              fill={isSelected ? "rgb(var(--brand))" : "rgb(var(--border-strong))"}
                            />
                          </svg>
                        </div>

                        {/* 5 Branch Leaf Signal Chips (Right column of tree) */}
                        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 md:col-span-6">
                          {bp.signals.map((sigLabel, sIdx) => {
                            const liveSig = livePillar?.signals[sIdx];
                            const sUi = liveSig ? statusUi(liveSig.status) : null;
                            const isSigActive =
                              isSelected &&
                              ((liveSig && selectedSignalId === liveSig.id) ||
                                (!selectedSignalId && sIdx === 0));

                            return (
                              <button
                                key={sigLabel}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPillarId(bp.id);
                                  if (liveSig) setSelectedSignalId(liveSig.id);
                                }}
                                className={cn(
                                  "flex items-center justify-between gap-1.5 rounded-sm border px-2.5 py-1.5 text-left text-caption transition-colors",
                                  isSigActive
                                    ? "border-brand bg-surface text-text font-medium shadow-card"
                                    : "border-border bg-surface-2/60 text-text-muted hover:text-text"
                                )}
                              >
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "h-1.5 w-1.5 shrink-0 rounded-full",
                                      sUi ? sUi.dotClass : "bg-text-subtle"
                                    )}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{sigLabel}</span>
                                </span>
                                {liveSig && (
                                  <span className="nums shrink-0 font-mono text-[10px] font-semibold text-text">
                                    {liveSig.score !== null ? `${liveSig.score}` : "N/A"}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </StaggerItem>
                );
              })}
            </Stagger>
          </div>
        </Card>
      </Reveal>

      {/* Detailed Selected Pillar + Signal Inspector & Prioritized Action Plan */}
      {!report && !loading ? (
        <EmptyState
          lottie="neural-wave"
          icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
          title="Enter any URL to populate all 5 ecosystem pillars"
          description="SEO & GEO Studio evaluates technical health, direct answers, AI citations, crawler eligibility, and UX readiness automatically for any site type."
        />
      ) : report && activePillar ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Selected Pillar & Signal Breakdown */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <div>
                <CardTitle>
                  {activePillar.code} — {activePillar.title}
                </CardTitle>
                <CardDescription>{activePillar.question}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <ProvenanceBadge status={activePillar.provenance} />
                <Badge variant={statusUi(activePillar.status).variant}>
                  {activePillar.score}/100
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 pt-2">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activePillar.id}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: MOTION_DURATIONS.component, ease: MOTION_EASINGS.reveal }}
                  className="space-y-2.5"
                >
                  {activePillar.signals.map((sig) => {
                    const ui = statusUi(sig.status);
                    const SigIcon = ui.icon;
                    const focused = activeSignal?.id === sig.id;
                    return (
                      <div
                        key={sig.id}
                        onClick={() => setSelectedSignalId(sig.id)}
                        className={cn(
                          "cursor-pointer rounded-md border p-3.5 transition-colors",
                          focused
                            ? "border-brand/60 bg-surface-2/80"
                            : "border-border bg-surface hover:border-border-strong"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-body font-semibold text-text">
                            <SigIcon className={cn("h-4 w-4", ui.textClass)} aria-hidden="true" />
                            <span>{sig.label}</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <ProvenanceBadge status={sig.provenance} />
                            <Badge variant={ui.variant} className="nums">
                              {sig.score !== null ? `${sig.score}/100` : "Unavailable"}
                            </Badge>
                          </div>
                        </div>

                        <p className="mt-2 text-caption text-text-muted">
                          <strong className="text-text">Measured evidence:</strong> {sig.evidence}
                        </p>
                        <p className="mt-1 text-caption text-text-muted">
                          <strong className="text-text">Next step:</strong> {sig.remediation}
                        </p>
                      </div>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </CardContent>
          </Card>

          {/* Top Priority Universal Recommendations */}
          <Card className="h-fit lg:col-span-5">
            <CardHeader>
              <div>
                <CardTitle>Priority Action Plan</CardTitle>
                <CardDescription>
                  Tailored for {report.verticalLabel} sites across all five pillars
                </CardDescription>
              </div>
              <Badge variant="neutral">{report.topActions.length} actions</Badge>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-2">
              {report.topActions.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-success/40 bg-success-soft/30 p-3 text-caption text-success-fg">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>All 25 measured Search Everywhere signals meet target thresholds.</span>
                </div>
              ) : (
                report.topActions.map((act, idx) => (
                  <div
                    key={`${act.pillar}-${act.signalLabel}-${idx}`}
                    className="rounded-sm border border-border bg-surface-2/50 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-body font-medium text-text">
                        {act.signalLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline">{act.pillar}</Badge>
                        <Badge variant={act.severity === "high" ? "error" : "warning"}>
                          {act.severity}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-caption leading-relaxed text-text-muted">
                      {act.remediation}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
