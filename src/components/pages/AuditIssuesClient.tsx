"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Globe,
  Heading,
  Image as ImageIcon,
  Info,
  Link2,
  Map as MapIcon,
  Play,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CrawlingDiagnosticsPanel,
} from "@/components/audit/CrawlingDiagnosticsPanel";
import {
  IssueCardList,
  type DetailedSeverity,
  type EnrichedAuditIssue,
} from "@/components/audit/IssueCardList";
import { IssueDetailDrawer } from "@/components/audit/IssueDetailDrawer";
import {
  CountUp,
  Reveal,
  RollingNumber,
  SignalPulse,
  Spotlight,
} from "@/components/motion";
import {
  FilterTabs,
  InlineAlert,
  PageHeader,
  ScoreRing,
  Sparkline,
} from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Card, Input, toast } from "@/components/ui/index";
import type { ActionItem, FullWebsiteAuditReport } from "@/core/full-audit/types";
import { AUDIT_DIMENSIONS, buildIssuesByDimension } from "@/lib/audit-view-model";
import {
  MOTION_DURATIONS,
  MOTION_SPRINGS,
  STAGGER_CONFIG,
  tabSlideVariants,
} from "@/lib/motion/config";
import { cn } from "@/lib/utils";

const DIMENSION_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  security: Shield,
  crawling: Globe,
  redirects: RefreshCw,
  sitemap: MapIcon,
  meta: FileText,
  content: FileText,
  headings: Heading,
  images: ImageIcon,
  links: Link2,
  speed: Zap,
  geo: Sparkles,
};

const ALL_SEVERITIES: DetailedSeverity[] = ["critical", "high", "medium", "low"];

const SEVERITY_PILL_META: Record<
  DetailedSeverity,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activeCls: string;
  }
> = {
  critical: {
    label: "Critical",
    icon: AlertCircle,
    activeCls: "border-error/45 bg-error-soft text-error-fg",
  },
  high: {
    label: "High",
    icon: AlertTriangle,
    activeCls: "border-high/45 bg-high-soft text-high-fg",
  },
  medium: {
    label: "Medium",
    icon: AlertTriangle,
    activeCls: "border-warning/45 bg-warning-soft text-warning-fg",
  },
  low: {
    label: "Low",
    icon: Info,
    activeCls: "border-notice/45 bg-notice-soft text-notice-fg",
  },
};

function buildSnippetForIssue(dimensionId: string, title: string, targetUrl: string): string {
  const t = title.toLowerCase();
  if (t.includes("canonical")) {
    return `<link rel="canonical" href="${targetUrl}" />`;
  }
  if (t.includes("robots") || dimensionId === "crawling") {
    return `User-agent: *\nAllow: /\nSitemap: ${new URL(targetUrl).origin}/sitemap.xml`;
  }
  if (t.includes("sitemap")) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${targetUrl}</loc></url>\n</urlset>`;
  }
  if (dimensionId === "geo" || t.includes("schema") || t.includes("json-ld")) {
    return `<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Organization",\n  "url": "${targetUrl}"\n}\n</script>`;
  }
  if (dimensionId === "meta" || t.includes("title") || t.includes("meta")) {
    return `<title>Primary Keyword — Brand Name (50–60 chars)</title>\n<meta name="description" content="Concise grounded summary within 150–160 characters ending with a clear action." />`;
  }
  if (dimensionId === "headings") {
    return `<h1>Single Descriptive Page Heading</h1>\n<h2>Supporting Topic Section</h2>`;
  }
  if (dimensionId === "images") {
    return `<img src="/hero.webp" alt="Descriptive context-grounded alt text" width="1200" height="800" loading="lazy" />`;
  }
  return `<!-- Verified remediation target: ${targetUrl} -->`;
}

function buildStepsForIssue(howToFix: string, dimensionLabel: string): string[] {
  const sentences = howToFix
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length >= 2) return sentences.slice(0, 4);
  return [
    howToFix,
    `Apply the updated ${dimensionLabel.toLowerCase()} template across all affected URLs.`,
    "Re-run the audit to confirm the check transitions to Passed.",
  ];
}

function mapActionMeta(
  actionPlan: ActionItem[],
): Map<string, { severity: DetailedSeverity; effort: "low" | "medium" | "high"; impact: string }> {
  const map = new Map<
    string,
    { severity: DetailedSeverity; effort: "low" | "medium" | "high"; impact: string }
  >();
  for (const item of actionPlan) {
    const severity: DetailedSeverity =
      item.priority === "P0"
        ? "critical"
        : item.priority === "P1"
          ? "high"
          : item.priority === "P2"
            ? "medium"
            : "low";
    map.set(item.id, { severity, effort: item.effort, impact: item.impact });
  }
  return map;
}

function enrichReportIssues(report: FullWebsiteAuditReport | null): EnrichedAuditIssue[] {
  if (!report) return [];
  const byDim = buildIssuesByDimension(report);
  const actionMeta = mapActionMeta(report.actionPlan);
  const out: EnrichedAuditIssue[] = [];

  for (const dim of AUDIT_DIMENSIONS) {
    const list = byDim[dim.id] ?? [];
    for (const row of list) {
      const meta = actionMeta.get(row.id);
      const severity: DetailedSeverity =
        meta?.severity ??
        (row.severity === "error" ? "high" : row.severity === "warning" ? "medium" : "low");
      const impactScore =
        severity === "critical" ? 95 : severity === "high" ? 78 : severity === "medium" ? 54 : 30;
      const legacySeverity = row.severity === "success" ? "notice" : row.severity;

      out.push({
        id: row.id,
        dimensionId: dim.id,
        dimensionLabel: dim.label,
        title: row.title,
        severity,
        legacySeverity,
        pagesCount: row.pagesCount,
        fixedCount: row.fixedCount ?? 0,
        newCount: row.newCount ?? 0,
        impactScore,
        effort: meta?.effort ?? (severity === "critical" || severity === "high" ? "medium" : "low"),
        whatIsWrong: row.description,
        whyItMatters:
          meta?.impact ||
          `Affects ${dim.label.toLowerCase()} signals, crawl efficiency, and search/AI visibility.`,
        howToFixSteps: buildStepsForIssue(row.howToFix, dim.label),
        codeSnippet: buildSnippetForIssue(dim.id, row.title, report.targetUrl),
        affectedUrls: row.affectedUrls ?? [report.targetUrl],
        viewAllHref: row.viewAllHref,
      });
    }
  }
  return out;
}

export function AuditIssuesClient() {
  const prefersReduced = useReducedMotion();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    activeProperty,
    auditReport,
    previousAuditReport,
    auditLoading,
    auditError,
    runFullWebsiteAudit,
  } = useWorkspace();

  const categoryParam = searchParams?.get("category") ?? "all";
  const viewParam = searchParams?.get("view") ?? "all";

  const [selectedSeverities, setSelectedSeverities] = React.useState<DetailedSeverity[]>(ALL_SEVERITIES);
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [resolvedIds, setResolvedIds] = React.useState<Set<string>>(new Set());
  const [drawerIssue, setDrawerIssue] = React.useState<EnrichedAuditIssue | null>(null);

  const tabIds = React.useMemo(() => ["all", ...AUDIT_DIMENSIONS.map((d) => d.id)], []);
  const prevTabIndexRef = React.useRef<number>(0);
  const currentTabIndex = Math.max(0, tabIds.indexOf(categoryParam));
  const tabDirection = currentTabIndex >= prevTabIndexRef.current ? 1 : -1;

  React.useEffect(() => {
    prevTabIndexRef.current = currentTabIndex;
  }, [currentTabIndex]);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 150);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const allIssues = React.useMemo(() => enrichReportIssues(auditReport), [auditReport]);
  const prevIssues = React.useMemo(() => enrichReportIssues(previousAuditReport), [previousAuditReport]);

  const countsByDimension = React.useMemo(() => {
    const counts: Record<string, number> = { all: allIssues.length };
    for (const dim of AUDIT_DIMENSIONS) {
      counts[dim.id] = allIssues.filter((i) => i.dimensionId === dim.id).length;
    }
    return counts;
  }, [allIssues]);

  const scopedIssues = React.useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return allIssues.filter((issue) => {
      if (categoryParam !== "all" && issue.dimensionId !== categoryParam) return false;
      if (!selectedSeverities.includes(issue.severity)) return false;
      if (viewParam === "new" && issue.newCount === 0) return false;
      if (viewParam === "fixed" && issue.fixedCount === 0) return false;
      if (viewParam === "resolved" && !resolvedIds.has(issue.id)) return false;
      if (
        q &&
        !issue.title.toLowerCase().includes(q) &&
        !issue.whatIsWrong.toLowerCase().includes(q) &&
        !issue.dimensionLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allIssues, categoryParam, debouncedSearch, resolvedIds, selectedSeverities, viewParam]);

  function updateQuery(nextCategory: string, nextView: string) {
    const params = new URLSearchParams();
    if (nextCategory && nextCategory !== "all") params.set("category", nextCategory);
    if (nextView && nextView !== "all") params.set("view", nextView);
    const qs = params.toString();
    router.replace(qs ? `/audit/issues?${qs}` : "/audit/issues");
  }

  function clearAllFilters() {
    setSelectedSeverities(ALL_SEVERITIES);
    setSearchInput("");
    setDebouncedSearch("");
    updateQuery("all", "all");
  }

  function toggleSeverity(sev: DetailedSeverity) {
    setSelectedSeverities((prev) => {
      if (prev.includes(sev)) {
        return prev.length > 1 ? prev.filter((s) => s !== sev) : prev;
      }
      return [...prev, sev];
    });
  }

  function toggleResolved(issueId: string) {
    setResolvedIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) {
        next.delete(issueId);
        toast.info("Issue reopened");
      } else {
        next.add(issueId);
        toast.success("Issue marked resolved");
      }
      return next;
    });
  }

  function handleShare() {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (shareUrl) {
      void navigator.clipboard.writeText(shareUrl);
      toast.success("Shareable report link copied");
    }
  }

  function exportCsv() {
    const rows = [
      ["Issue", "Category", "Severity", "Effort", "URLs", "What is wrong", "Why it matters", "How to fix"],
      ...scopedIssues.map((i) => [
        i.title,
        i.dimensionLabel,
        i.severity,
        i.effort,
        String(i.pagesCount),
        i.whatIsWrong,
        i.whyItMatters,
        i.howToFixSteps.join(" | "),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `seo-issue-report-${auditReport?.domain || "site"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const severityCounts = React.useMemo(() => {
    const countFor = (list: EnrichedAuditIssue[], sev: DetailedSeverity) =>
      list.filter((i) => i.severity === sev && !resolvedIds.has(i.id)).length;
    const crit = countFor(allIssues, "critical");
    const high = countFor(allIssues, "high");
    const med = countFor(allIssues, "medium");
    const low = countFor(allIssues, "low");
    const passed = auditReport
      ? Math.max(0, 24 - (crit + high + med + low)) + resolvedIds.size
      : 0;

    const pCrit = prevIssues.filter((i) => i.severity === "critical").length;
    const pHigh = prevIssues.filter((i) => i.severity === "high").length;
    const pMed = prevIssues.filter((i) => i.severity === "medium").length;
    const pLow = prevIssues.filter((i) => i.severity === "low").length;
    const pPassed = previousAuditReport ? Math.max(0, 24 - (pCrit + pHigh + pMed + pLow)) : passed;

    return [
      { id: "critical", label: "Critical", value: crit, prev: pCrit, icon: AlertCircle, tone: "text-error-fg", sparkTone: "error" as const, bg: "bg-error-soft" },
      { id: "high", label: "High", value: high, prev: pHigh, icon: AlertTriangle, tone: "text-high-fg", sparkTone: "error" as const, bg: "bg-high-soft" },
      { id: "medium", label: "Medium", value: med, prev: pMed, icon: AlertTriangle, tone: "text-warning-fg", sparkTone: "muted" as const, bg: "bg-warning-soft" },
      { id: "low", label: "Low", value: low, prev: pLow, icon: Info, tone: "text-notice-fg", sparkTone: "brand" as const, bg: "bg-notice-soft" },
      { id: "passed", label: "Passed", value: passed, prev: pPassed, icon: CheckCircle2, tone: "text-success-fg", sparkTone: "success" as const, bg: "bg-success-soft" },
    ];
  }, [allIssues, auditReport, prevIssues, previousAuditReport, resolvedIds]);

  const hasActiveFilters =
    categoryParam !== "all" ||
    viewParam !== "all" ||
    selectedSeverities.length !== ALL_SEVERITIES.length ||
    Boolean(debouncedSearch.trim());

  const domainDisplay = auditReport?.domain || activeProperty.url.replace(/^https?:\/\//, "").replace(/\/$/, "") || "No domain selected";
  const lastCrawlLabel = auditReport
    ? `Crawled ${new Date(auditReport.createdAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "Standby — run an audit";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Issue Report"
        description="Inspect technical, content, crawling, and GEO findings with guided remediation steps."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{domainDisplay}</Badge>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-0.5 text-caption text-text-muted">
              <SignalPulse tone={auditReport ? "success" : "brand"} active />
              <span>{lastCrawlLabel}</span>
            </span>
          </div>
        }
        secondaryActions={[
          {
            label: "Share",
            onClick: handleShare,
            icon: <Share2 className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            label: "Export report",
            onClick: exportCsv,
            disabled: scopedIssues.length === 0,
            icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
          },
        ]}
        primaryAction={
          <Button
            variant="primary"
            loading={auditLoading}
            onClick={() => void runFullWebsiteAudit()}
            icon={<Play className="h-4 w-4" aria-hidden="true" />}
          >
            Run audit
          </Button>
        }
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Audit could not complete"
          description={`${auditError} Verify the target URL is reachable and run the audit again.`}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}

      {/* Summary Strip: Radial ScoreRing + 5 Severity Counters with Sparklines */}
      <Reveal className="grid gap-4 lg:grid-cols-12">
        <Card className="overflow-hidden lg:col-span-4">
          <Spotlight className="flex h-full items-center p-4 md:p-5">
            <ScoreRing
              score={auditReport?.overallScore ?? null}
              label="Site Health"
              subtitle={
                auditReport
                  ? `${allIssues.length} findings across ${AUDIT_DIMENSIONS.length} categories`
                  : "Run an audit to score this property"
              }
            />
          </Spotlight>
        </Card>

        <div className="grid gap-3 sm:grid-cols-5 lg:col-span-8">
          {severityCounts.map((item, idx) => {
            const Icon = item.icon;
            const sparkData = [item.prev, Math.round((item.prev + item.value) / 2), item.value];
            return (
              <motion.div
                key={item.id}
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: MOTION_DURATIONS.component,
                  delay: STAGGER_CONFIG.cappedDelay(idx),
                }}
              >
                <Card className="h-full overflow-hidden">
                  <Spotlight className="flex h-full flex-col justify-between p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("inline-flex items-center gap-1.5 text-caption font-semibold", item.tone)}>
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {item.label}
                      </span>
                      <Sparkline data={sparkData} tone={item.sparkTone} className="w-12" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="nums text-title font-semibold text-text">
                        {auditReport ? <CountUp value={item.value} /> : "—"}
                      </span>
                      {auditReport && previousAuditReport && (
                        <span className="nums text-caption text-text-muted">
                          vs {item.prev}
                        </span>
                      )}
                    </div>
                  </Spotlight>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </Reveal>

      {/* Category Tabs with Sliding Layout Indicator */}
      <nav aria-label="Audit issue categories" className="border-b border-border">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
          {[
            { id: "all", label: "All Categories", icon: Globe },
            ...AUDIT_DIMENSIONS.map((d) => ({
              id: d.id,
              label: d.shortLabel,
              icon: DIMENSION_ICONS[d.id] ?? Globe,
            })),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = categoryParam === tab.id;
            const count = countsByDimension[tab.id] ?? 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => updateQuery(tab.id, viewParam)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-sm px-3 py-2 text-caption font-medium transition-colors duration-fast ease-telemetry",
                  active ? "text-text" : "text-text-muted hover:text-text",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", active ? "text-brand" : "text-text-muted")} aria-hidden="true" />
                <span>{tab.label}</span>
                <span className="nums rounded-sm bg-surface-2 px-1.5 py-0.5 text-caption text-text-muted">
                  <RollingNumber value={count} />
                </span>
                {active && (
                  <motion.span
                    layoutId="issues-category-underline"
                    transition={MOTION_SPRINGS.interactive}
                    aria-hidden="true"
                    className="accent-gradient-bg absolute bottom-0 left-2 right-2 h-0.5 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Filter Toolbar + Rolling Count */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              value={viewParam}
              onChange={(next) => updateQuery(categoryParam, next)}
              options={[
                { id: "all", label: "All", count: allIssues.length },
                { id: "new", label: "New", count: allIssues.filter((i) => i.newCount > 0).length },
                { id: "fixed", label: "Fixed", count: allIssues.filter((i) => i.fixedCount > 0).length },
                { id: "resolved", label: "Resolved", count: resolvedIds.size },
              ]}
            />

            <div role="group" aria-label="Filter by severity" className="inline-flex flex-wrap items-center gap-1.5">
              {ALL_SEVERITIES.map((sev) => {
                const active = selectedSeverities.includes(sev);
                const meta = SEVERITY_PILL_META[sev];
                const Icon = meta.icon;
                return (
                  <button
                    key={sev}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleSeverity(sev)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-2.5 py-1 text-caption font-medium transition-colors duration-fast ease-telemetry",
                      active ? meta.activeCls : "border-border bg-surface text-text-muted hover:text-text",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex w-full items-center gap-3 sm:w-auto">
            <div className="w-full sm:w-64">
              <Input
                type="search"
                placeholder="Search issues or categories..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Search audit issues"
              />
            </div>
            <div aria-live="polite" className="shrink-0 text-caption text-text-muted">
              <RollingNumber value={scopedIssues.length} className="font-semibold text-text" /> shown
            </div>
          </div>
        </div>

        <AnimatePresence>
          {hasActiveFilters && (
            <motion.div
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              className="flex flex-wrap items-center gap-2"
            >
              <span className="text-caption text-text-muted">Active filters:</span>
              {categoryParam !== "all" && (
                <Badge variant="notice">Category: {categoryParam}</Badge>
              )}
              {viewParam !== "all" && <Badge variant="notice">View: {viewParam}</Badge>}
              {debouncedSearch.trim() && (
                <Badge variant="notice">Query: {debouncedSearch.trim()}</Badge>
              )}
              <Button size="sm" variant="ghost" onClick={clearAllFilters}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear all
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Category Content Crossfade + Crawling Visuals */}
      <AnimatePresence mode="wait" custom={tabDirection} initial={false}>
        <motion.div
          key={`${categoryParam}-${viewParam}`}
          custom={tabDirection}
          variants={prefersReduced ? undefined : tabSlideVariants}
          initial={prefersReduced ? { opacity: 0 } : "enter"}
          animate={prefersReduced ? { opacity: 1 } : "center"}
          exit={prefersReduced ? { opacity: 0 } : "exit"}
          className="space-y-6"
        >
          {(categoryParam === "crawling" || categoryParam === "sitemap") && (
            <CrawlingDiagnosticsPanel report={auditReport} />
          )}

          <IssueCardList
            items={scopedIssues}
            searchQuery={debouncedSearch}
            resolvedIds={resolvedIds}
            hasReport={Boolean(auditReport)}
            onInspect={setDrawerIssue}
            onClearFilters={clearAllFilters}
            onRunAudit={() => void runFullWebsiteAudit()}
          />
        </motion.div>
      </AnimatePresence>

      <IssueDetailDrawer
        issue={drawerIssue}
        open={Boolean(drawerIssue)}
        resolved={drawerIssue ? resolvedIds.has(drawerIssue.id) : false}
        onOpenChange={(open) => {
          if (!open) setDrawerIssue(null);
        }}
        onToggleResolved={toggleResolved}
      />
    </div>
  );
}
