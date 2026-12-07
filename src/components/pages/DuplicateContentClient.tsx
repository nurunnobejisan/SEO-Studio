"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Info,
  Play,
  RefreshCw,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  EmptyState,
  InlineAlert,
  PageHeader,
} from "@/components/data/index";
import {
  CountUp,
  Reveal,
  SignalPulse,
  Spotlight,
  Stagger,
  StaggerItem,
} from "@/components/motion";
import { LottieScene } from "@/components/motion/LottieScene";
import { CrawlPulseScene } from "@/components/motion/TelemetryScenes";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  SelectField,
  SelectItem,
  Switch,
  toast,
} from "@/components/ui/index";
import { apiErrorMessage } from "@/lib/api";
import { downloadBase64WithCountdown } from "@/lib/download-manager";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";
import type { DuplicateContentOutput } from "@/tasks/duplicate-content-audit/render";
import type { DuplicateCluster } from "@/tasks/duplicate-content-audit/schema";

type ClusterFilter = "all" | DuplicateCluster["clusterType"];

const CLUSTER_TABS: Array<{ id: ClusterFilter; label: string }> = [
  { id: "all", label: "All Findings" },
  { id: "exact-duplicate", label: "Exact Duplicates" },
  { id: "duplicate-title", label: "Duplicate Titles" },
  { id: "duplicate-meta", label: "Duplicate Meta" },
  { id: "thin-content", label: "Thin Content" },
];

const SEVERITY_BADGE = {
  high: { variant: "error" as const, icon: AlertCircle, label: "High", tone: "error" as const },
  medium: { variant: "warning" as const, icon: AlertTriangle, label: "Medium", tone: "warning" as const },
  low: { variant: "notice" as const, icon: Info, label: "Low", tone: "notice" as const },
};

const CLUSTER_LABEL: Record<DuplicateCluster["clusterType"], string> = {
  "exact-duplicate": "Exact Duplicate Body",
  "duplicate-title": "Duplicate <title>",
  "duplicate-meta": "Duplicate Meta Desc",
  "thin-content": "Thin Content (<250w)",
};

export function DuplicateContentClient() {
  const prefersReduced = useReducedMotion();
  const { activeProperty, refreshRuns } = useWorkspace();

  const [targetUrl, setTargetUrl] = React.useState(activeProperty.url || "");
  const [maxPages, setMaxPages] = React.useState("25");
  const [forceRecrawl, setForceRecrawl] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<DuplicateContentOutput | null>(null);

  const [activeTab, setActiveTab] = React.useState<ClusterFilter>("all");
  const [search, setSearch] = React.useState("");
  const [expandedIdx, setExpandedIdx] = React.useState<number | null>(0);
  const [copiedUrl, setCopiedUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (activeProperty.url && !targetUrl) {
      setTargetUrl(activeProperty.url);
    }
  }, [activeProperty.url, targetUrl]);

  React.useEffect(() => {
    let cancelled = false;
    async function loadLatest() {
      try {
        const res = await fetch("/api/tasks/duplicate-content-audit/runs", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          runs?: Array<{ status: string; outputs?: DuplicateContentOutput | null }>;
        };
        const latest = (json.runs ?? []).find((r) => r.outputs && r.outputs.summary);
        if (!cancelled && latest?.outputs) {
          setResult(latest.outputs);
        }
      } catch {
        /* ignore */
      }
    }
    void loadLatest();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setError("Enter a website URL (for example https://example.com) to run Duplicate Content Audit.");
      return;
    }

    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/tasks/duplicate-content-audit/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: trimmed,
          maxPages: Number(maxPages) || 25,
          forceRecrawl,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: unknown;
        data?: DuplicateContentOutput;
      };
      if (!res.ok || !json.data) {
        throw new Error(apiErrorMessage(json) || "Duplicate Content Audit failed.");
      }
      setResult(json.data);
      setExpandedIdx(json.data.rows.length > 0 ? 0 : null);
      toast.success(
        `Analyzed ${json.data.summary.totalPages} pages (${json.data.rows.length} findings)`
      );
      void refreshRuns();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  function handleDownloadXlsx() {
    if (!result?.xlsxBase64) return;
    downloadBase64WithCountdown(
      result.xlsxBase64,
      `duplicate-content-audit-${result.crawledUrl?.replace(/^https?:\/\//, "").replace(/[^a-z0-9.-]/gi, "-") || "site"}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      2
    );
  }

  function handleExportCsv() {
    if (!result) return;
    const headers = ["Cluster Type", "Primary URL", "Affected URLs", "Severity", "Recommended Action", "Rationale"];
    const csvRows = [
      headers,
      ...filteredRows.map((r) => [
        r.clusterType,
        r.primaryUrl,
        r.affectedUrls.join(" | "),
        r.severity,
        r.recommendedAction,
        r.rationale,
      ]),
    ];
    const csv = csvRows
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "duplicate-content-audit.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyText(urlStr: string) {
    void navigator.clipboard?.writeText(urlStr);
    setCopiedUrl(urlStr);
    setTimeout(() => setCopiedUrl((prev) => (prev === urlStr ? null : prev)), 1500);
  }

  const rows = React.useMemo(() => result?.rows ?? [], [result]);

  const countsByType = React.useMemo(() => {
    const map: Record<ClusterFilter, number> = {
      all: rows.length,
      "exact-duplicate": 0,
      "duplicate-title": 0,
      "duplicate-meta": 0,
      "thin-content": 0,
    };
    for (const r of rows) {
      map[r.clusterType] = (map[r.clusterType] ?? 0) + 1;
    }
    return map;
  }, [rows]);

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (activeTab !== "all" && r.clusterType !== activeTab) return false;
      if (!q) return true;
      return (
        r.primaryUrl.toLowerCase().includes(q) ||
        r.affectedUrls.some((u) => u.toLowerCase().includes(q)) ||
        r.rationale.toLowerCase().includes(q) ||
        r.recommendedAction.toLowerCase().includes(q)
      );
    });
  }, [rows, activeTab, search]);

  const summary = result?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duplicate Content Audit"
        description="Paste any website URL to automatically crawl pages and detect duplicate body content, repeated titles, shared meta descriptions, and thin pages."
        meta={
          result?.crawledUrl ? (
            <Badge variant="neutral" className="gap-1.5 font-mono text-caption">
              <SignalPulse tone="success" />
              <span>{result.crawledUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
            </Badge>
          ) : undefined
        }
        secondaryActions={
          result
            ? [
                {
                  label: "Export CSV",
                  onClick: handleExportCsv,
                  disabled: filteredRows.length === 0,
                  icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                ...(result.xlsxBase64
                  ? [
                      {
                        label: "Download .xlsx",
                        onClick: handleDownloadXlsx,
                        icon: <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />,
                      },
                    ]
                  : []),
              ]
            : undefined
        }
      />

      {/* URL-Only Auto-Audit Bar */}
      <Reveal>
        <Card className="glass-surface overflow-hidden">
          <Spotlight className="p-4 md:p-5">
            <form onSubmit={handleRunAudit} className="space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                <div className="flex-1">
                  <Input
                    label="Website URL"
                    placeholder="https://www.example.com or example.com"
                    value={targetUrl}
                    onChange={(e) => setTargetUrl(e.target.value)}
                    disabled={running}
                    aria-label="Target website URL"
                  />
                </div>
                <div className="w-full sm:w-40">
                  <SelectField
                    label="Max pages"
                    value={maxPages}
                    onValueChange={setMaxPages}
                    disabled={running}
                  >
                    <SelectItem value="10">10 pages</SelectItem>
                    <SelectItem value="25">25 pages</SelectItem>
                    <SelectItem value="50">50 pages</SelectItem>
                  </SelectField>
                </div>
                <label className="flex h-10 items-center gap-2 rounded-sm border border-border bg-surface px-3 text-caption text-text">
                  <Switch
                    checked={forceRecrawl}
                    onCheckedChange={setForceRecrawl}
                    disabled={running}
                  />
                  <span>Fresh crawl</span>
                </label>
                <Button
                  type="submit"
                  variant="primary"
                  loading={running}
                  icon={
                    running ? (
                      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )
                  }
                  className="shrink-0"
                >
                  {running ? "Auto-crawling & auditing..." : "Run Auto-Audit"}
                </Button>
              </div>
              <p className="text-caption text-text-muted">
                Automatically crawls the URL if no recent crawl exists for its domain, clusters identical content hashes, flags duplicate titles and meta descriptions, and exports an Excel sheet.
              </p>
            </form>
          </Spotlight>
        </Card>
      </Reveal>

      {error && (
        <InlineAlert
          variant="error"
          title="Duplicate Content Audit could not complete"
          description={error}
        />
      )}

      {running && (
        <CrawlPulseScene
          active
          label={`Crawling ${targetUrl} and clustering duplicate signals...`}
          sublabel="Evaluating normalized body hashes, title tags, meta descriptions, canonicals, and word counts"
        />
      )}

      {/* Summary Strip */}
      {summary && (
        <Stagger className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Pages Audited", value: summary.totalPages, tone: "brand" as const },
            { label: "Exact Duplicates", value: summary.exactDuplicateClusters, tone: "error" as const },
            { label: "Duplicate Titles", value: summary.duplicateTitleGroups, tone: "warning" as const },
            { label: "Duplicate Meta", value: summary.duplicateMetaGroups, tone: "notice" as const },
            { label: "Thin Pages (<250w)", value: summary.thinPageCount, tone: "warning" as const },
          ].map((tile, idx) => (
            <StaggerItem key={tile.label} index={idx}>
              <Card className="overflow-hidden">
                <Spotlight tone={tile.tone} className="space-y-1 p-4">
                  <p className="text-caption font-medium text-text-muted">{tile.label}</p>
                  <p className="nums font-display text-title font-semibold text-text">
                    <CountUp value={tile.value} />
                  </p>
                </Spotlight>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      {/* Results Area */}
      {!result && !running ? (
        <EmptyState
          lottie="radar-scan"
          icon={<Globe className="h-5 w-5" aria-hidden="true" />}
          title="Ready to audit any URL for duplicate content"
          description="Enter a domain above and click Run Auto-Audit to automatically crawl pages and inspect duplicate titles, meta descriptions, body hashes, and thin content."
        />
      ) : result && rows.length === 0 && !running ? (
        <Card className="p-8 text-center">
          <div className="mx-auto flex max-w-md flex-col items-center gap-3">
            <LottieScene variant="empty-passed" size={82} />
            <h2 className="text-heading text-text">Zero duplicate content issues found</h2>
            <p className="text-body text-text-muted">
              Crawled <strong className="nums text-text">{result.summary.totalPages}</strong> pages on{" "}
              <span className="font-mono">{result.crawledUrl}</span> with unique titles, unique meta descriptions, distinct body hashes, and sufficient copy length.
            </p>
          </div>
        </Card>
      ) : result && rows.length > 0 ? (
        <div className="space-y-4">
          {/* Category Tabs & Search */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <nav aria-label="Duplicate cluster filter tabs" className="flex flex-wrap gap-1">
              {CLUSTER_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-caption font-medium transition-colors",
                      isActive ? "text-text" : "text-text-muted hover:text-text"
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="dup-audit-tab-pill"
                        transition={MOTION_SPRINGS.interactive}
                        className="absolute inset-0 rounded-sm border border-border bg-surface-2"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    <span className="nums relative z-10 rounded-full bg-surface px-1.5 py-0.2 text-[10px] text-text-muted">
                      {countsByType[tab.id]}
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="w-full sm:w-64">
              <Input
                type="search"
                placeholder="Search URLs or rationale..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter duplicate content findings"
              />
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <EmptyState
              lottie="empty-search"
              title="No matching clusters"
              description="Try clearing the search query or selecting another finding category."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setActiveTab("all");
                    setSearch("");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredRows.map((row, idx) => {
                const sev = SEVERITY_BADGE[row.severity];
                const SevIcon = sev.icon;
                const isOpen = expandedIdx === idx;
                const matchingCluster = (result.clusters ?? []).find(
                  (c) =>
                    c.clusterType === row.clusterType &&
                    c.urls.some((u) => u.url === row.primaryUrl || row.affectedUrls.includes(u.url))
                );

                return (
                  <Card key={`${row.clusterType}-${row.primaryUrl}-${idx}`} className="overflow-hidden">
                    <Spotlight tone={sev.tone}>
                      <div className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={sev.variant} className="gap-1">
                                <SevIcon className="h-3 w-3" aria-hidden="true" />
                                <span>{sev.label}</span>
                              </Badge>
                              <Badge variant="outline">{CLUSTER_LABEL[row.clusterType]}</Badge>
                              <Badge variant="neutral">{row.recommendedAction}</Badge>
                              <span className="nums text-caption text-text-muted">
                                {row.affectedUrls.length} URL{row.affectedUrls.length === 1 ? "" : "s"}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <a
                                href={row.primaryUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 truncate font-mono text-body font-medium text-link hover:underline"
                              >
                                <span className="truncate">{row.primaryUrl}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                              <button
                                type="button"
                                onClick={() => copyText(row.primaryUrl)}
                                className="rounded-sm p-1 text-text-muted hover:bg-surface-2 hover:text-text"
                                title="Copy primary URL"
                              >
                                {copiedUrl === row.primaryUrl ? (
                                  <Check className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </div>

                            <p className="max-w-[78ch] text-caption leading-relaxed text-text-muted">
                              {row.rationale}
                            </p>
                          </div>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpandedIdx(isOpen ? null : idx)}
                            icon={
                              isOpen ? (
                                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                              )
                            }
                          >
                            {isOpen ? "Hide URLs" : "Inspect URLs"}
                          </Button>
                        </div>
                      </div>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                            transition={{
                              duration: MOTION_DURATIONS.component,
                              ease: MOTION_EASINGS.reveal,
                            }}
                            className="overflow-hidden border-t border-border bg-surface-2/40"
                          >
                            <div className="space-y-2 p-4">
                              <p className="text-caption font-semibold text-text">
                                Affected URLs in cluster
                              </p>
                              <div className="divide-y divide-border rounded-sm border border-border bg-surface">
                                {(matchingCluster?.urls ?? row.affectedUrls.map((u) => ({
                                  url: u,
                                  canonical: null,
                                  wordCount: null as number | null,
                                  title: null as string | null,
                                }))).map((entry) => (
                                  <div
                                    key={entry.url}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-caption"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <a
                                        href={entry.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block truncate font-mono text-link hover:underline"
                                      >
                                        {entry.url}
                                      </a>
                                      {entry.title && (
                                        <p className="truncate text-text-muted">
                                          Title: {entry.title}
                                        </p>
                                      )}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                      {entry.wordCount !== null && (
                                        <Badge variant="outline" className="nums">
                                          {entry.wordCount} words
                                        </Badge>
                                      )}
                                      {entry.canonical ? (
                                        <Badge variant="neutral" className="max-w-[200px] truncate font-mono">
                                          canonical → {entry.canonical}
                                        </Badge>
                                      ) : (
                                        <Badge variant="warning">No canonical</Badge>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </Spotlight>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
