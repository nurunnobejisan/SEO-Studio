"use client";

import * as React from "react";
import Link from "next/link";
import { ExternalLink, GripVertical, Play } from "lucide-react";
import { Reorder } from "motion/react";
import { LandingHeroShowcase } from "@/components/dashboard/LandingHeroShowcase";
import {
  CategoryDonutChart,
  DataTable,
  DistributionChart,
  InlineAlert,
  KpiTile,
  MetricRow,
  PageHeader,
  ScoreRing,
  VitalsBar,
} from "@/components/data/index";
import { CrawlPulseScene } from "@/components/motion/TelemetryScenes";
import { Reveal, SignalPulse, Spotlight } from "@/components/motion";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/index";
import {
  buildCoreWebVitals,
  buildDistributionSeries,
  summarizeSeverityCounts,
} from "@/lib/audit-view-model";
import { MOTION_SPRINGS } from "@/lib/motion/config";
import { TASKS_CONFIG } from "@/tasks/tasks.config";

interface RecentRunRow {
  taskId: string;
  taskName: string;
  section: string;
  date: string;
  status: string;
  outputUrl: string | null;
}

export function DashboardPageClient() {
  const {
    activeProperty,
    autofillPropertyByUrl,
    setCommandPaletteOpen,
    setAutoPilotOpen,
    latestRuns,
    runsLoaded,
    auditReport,
    previousAuditReport,
    auditLoading,
    auditError,
    runFullWebsiteAudit,
  } = useWorkspace();

  const [urlInput, setUrlInput] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [addError, setAddError] = React.useState<string | null>(null);
  const [kpiOrder, setKpiOrder] = React.useState<Array<"errors" | "warnings" | "notices" | "sitemaps">>([
    "errors",
    "warnings",
    "notices",
    "sitemaps",
  ]);

  const hasProperty = Boolean(activeProperty.name.trim() || activeProperty.url.trim());

  async function handleAddByUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) {
      setAddError("Enter a property website URL.");
      return;
    }
    setAddError(null);
    setAdding(true);
    try {
      await autofillPropertyByUrl(urlInput);
      setUrlInput("");
    } catch (err) {
      setAddError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  const readyTasks = React.useMemo(
    () => TASKS_CONFIG.filter((t) => t.phase === 1 || t.status === "Done"),
    []
  );
  const completedCount = React.useMemo(
    () => readyTasks.filter((t) => latestRuns[t.id]?.status === "Done").length,
    [readyTasks, latestRuns]
  );
  const nextThreeTasks = React.useMemo(
    () => readyTasks.filter((t) => latestRuns[t.id]?.status !== "Done").slice(0, 3),
    [readyTasks, latestRuns]
  );

  const recentRunRows = React.useMemo<RecentRunRow[]>(() => {
    return Object.values(latestRuns)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => {
        const cfg = TASKS_CONFIG.find((t) => t.id === r.taskId);
        return {
          taskId: r.taskId,
          taskName: cfg?.name ?? r.taskId,
          section: cfg?.section ?? "Audit",
          date: new Date(r.createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
          status: r.status,
          outputUrl: r.outputUrl,
        };
      });
  }, [latestRuns]);

  if (!hasProperty) {
    return (
      <LandingHeroShowcase
        onOpenPalette={() => setCommandPaletteOpen(true)}
        urlInput={urlInput}
        onUrlChange={setUrlInput}
        onAddByUrl={handleAddByUrl}
        addError={addError}
        adding={adding}
      />
    );
  }

  const currentCounts = summarizeSeverityCounts(auditReport);
  const prevCounts = summarizeSeverityCounts(previousAuditReport);
  const errorDelta =
    currentCounts.errors !== null && prevCounts.errors !== null
      ? currentCounts.errors - prevCounts.errors
      : null;
  const warningDelta =
    currentCounts.warnings !== null && prevCounts.warnings !== null
      ? currentCounts.warnings - prevCounts.warnings
      : null;
  const noticeDelta =
    currentCounts.notices !== null && prevCounts.notices !== null
      ? currentCounts.notices - prevCounts.notices
      : null;

  const lastCrawlText = auditReport
    ? `Last crawl: ${new Date(auditReport.createdAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "Last crawl: Not run yet";

  const progressPct = readyTasks.length > 0 ? Math.round((completedCount / readyTasks.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-4 py-2.5 text-caption" aria-label="Unified Workspace Navigation">
        <span className="font-medium text-text">
          Looking for the 26-Deliverable Automation Suite or Instant URL Auditor?
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/" className="rounded-sm border border-border bg-surface px-2.5 py-1 font-medium text-text hover:border-brand">
            Instant URL Audit (/)
          </Link>
          <Link href="/dashboard" className="rounded-sm bg-brand px-2.5 py-1 font-medium text-brand-fg">
            Fleet Command (/dashboard)
          </Link>
          <Link href="/reports" className="rounded-sm border border-border bg-surface px-2.5 py-1 font-medium text-text hover:border-brand">
            Report Center (/reports)
          </Link>
        </div>
      </div>
      <PageHeader
        title={activeProperty.name || activeProperty.url}
        description={lastCrawlText}
        meta={
          activeProperty.url ? (
            <a
              href={activeProperty.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-caption text-link hover:underline"
            >
              <span>{activeProperty.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : undefined
        }
        secondaryActions={[
          { label: "Open Audit Overview", href: "/audit" },
          { label: "Pipeline Runner", onClick: () => setAutoPilotOpen(true) },
        ]}
        primaryAction={
          <Button
            variant="primary"
            size="md"
            loading={auditLoading}
            onClick={() => void runFullWebsiteAudit()}
            icon={<Play className="h-4 w-4" aria-hidden="true" />}
          >
            Run full audit
          </Button>
        }
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Audit could not complete"
          description={auditError}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}

      {auditLoading && (
        <CrawlPulseScene
          active
          label={`Auditing ${activeProperty.name || activeProperty.url}...`}
          sublabel="Evaluating technical health, crawlability, headings, images, schema, and GEO readiness"
        />
      )}

      {/* Row 1: ScoreRing + Drag-to-reorder measured KPI tiles */}
      <Reveal className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="overflow-hidden sm:col-span-2 lg:col-span-2">
          <Spotlight className="flex h-full min-w-0 flex-col items-start gap-3 p-4 md:p-5 sm:flex-row sm:items-center">
            {auditLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <ScoreRing score={auditReport?.overallScore ?? null} />
            )}
          </Spotlight>
        </Card>

        <Reorder.Group
          as="div"
          axis="x"
          values={kpiOrder}
          onReorder={setKpiOrder}
          className="grid gap-4 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-4"
        >
          {kpiOrder.map((kpiId) => {
            const tileMap = {
              errors: {
                label: "Errors",
                value: currentCounts.errors,
                delta: errorDelta,
                goodWhen: "down" as const,
                caption: auditReport ? "P0 & P1 critical items" : "Not measured",
              },
              warnings: {
                label: "Warnings",
                value: currentCounts.warnings,
                delta: warningDelta,
                goodWhen: "down" as const,
                caption: auditReport ? "P2 optimization items" : "Not measured",
              },
              notices: {
                label: "Notices",
                value: currentCounts.notices,
                delta: noticeDelta,
                goodWhen: "down" as const,
                caption: auditReport ? "P3 informational checks" : "Not measured",
              },
              sitemaps: {
                label: "Sitemaps found",
                value: auditReport ? auditReport.crawlability.discoveredSitemaps.length : null,
                delta: undefined,
                goodWhen: undefined,
                caption: auditReport ? "Discovered from robots.txt" : "Not measured",
              },
            };
            const cfg = tileMap[kpiId];
            return (
              <Reorder.Item
                as="div"
                key={kpiId}
                value={kpiId}
                transition={MOTION_SPRINGS.reorder}
                whileDrag={{ scale: 1.03, zIndex: 20 }}
                className="group relative cursor-grab active:cursor-grabbing"
              >
                <span
                  className="pointer-events-none absolute right-2.5 top-2.5 z-20 text-text-subtle opacity-0 transition-opacity duration-micro group-hover:opacity-100"
                  title="Drag to reorder KPI widget"
                  aria-hidden="true"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </span>
                <KpiTile
                  label={cfg.label}
                  value={cfg.value}
                  delta={cfg.delta}
                  goodWhen={cfg.goodWhen}
                  caption={cfg.caption}
                />
              </Reorder.Item>
            );
          })}
        </Reorder.Group>
      </Reveal>

      {/* Row 2: Distribution Chart + Severity Donut + Vitals Bar */}
      <Reveal delay={0.08} className="grid gap-4 lg:grid-cols-3">
        <DistributionChart
          className="lg:col-span-1"
          data={buildDistributionSeries(auditReport)}
        />
        <CategoryDonutChart
          centerValue={auditReport?.overallScore ?? "—"}
          centerLabel="Health"
          data={[
            { name: "Errors", value: currentCounts.errors ?? 0, tone: "error" },
            { name: "Warnings", value: currentCounts.warnings ?? 0, tone: "warning" },
            { name: "Notices", value: currentCounts.notices ?? 0, tone: "notice" },
          ]}
        />
        <VitalsBar coreWebVitals={buildCoreWebVitals(auditReport)} />
      </Reveal>

      {/* Row 3: Domain Metrics + Task Progress */}
      <Reveal delay={0.14} className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader>
            <div className="flex items-center gap-2">
              <SignalPulse tone={auditReport?.crawlability.isIndexable ? "success" : "brand"} active={Boolean(auditReport)} />
              <div>
                <CardTitle>Domain Metrics</CardTitle>
                <CardDescription>Crawlability, response latency, and indexation signals</CardDescription>
              </div>
            </div>
            <Link href="/audit/pages" className="text-caption font-medium text-link hover:underline">
              Inspect pages &rarr;
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-border/50">
            <MetricRow
              label="Indexable status"
              value={auditReport ? (auditReport.crawlability.isIndexable ? "Indexable" : "Blocked") : null}
            />
            <MetricRow
              label="Average response time"
              value={auditReport ? `${auditReport.technicalHealth.responseTimeMs} ms` : null}
            />
            <MetricRow
              label="Canonical self-referencing"
              value={auditReport ? (auditReport.crawlability.isCanonicalSelfReferencing ? "Yes" : "No") : null}
            />
            <MetricRow
              label="Internal / External links"
              value={
                auditReport
                  ? `${auditReport.crawlability.totalInternalLinksDiscovered} / ${auditReport.crawlability.totalExternalLinksDiscovered}`
                  : null
              }
            />
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Task Progress</CardTitle>
              <CardDescription className="nums">
                {completedCount} / {readyTasks.length} ready workflows completed
              </CardDescription>
            </div>
            <Link href="/tasks" className="text-caption font-medium text-link hover:underline">
              All tasks &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="accent-gradient-bg h-full rounded-full transition-all duration-panel" style={{ width: `${progressPct}%` }} />
            </div>

            <ul className="divide-y divide-border">
              {nextThreeTasks.map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link
                      href={`/tasks?section=${encodeURIComponent(task.section)}`}
                      className="block truncate text-body font-medium text-text hover:text-link"
                    >
                      {task.name}
                    </Link>
                    <span className="text-caption text-text-muted">{task.section}</span>
                  </div>
                  <Badge variant="outline">{task.outputType.toUpperCase()}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </Reveal>

      {/* Row 4: Recent Runs DataTable */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-heading text-text">Recent Runs</h2>
          <Link href="/reports/history" className="text-caption font-medium text-link hover:underline">
            Full history &rarr;
          </Link>
        </div>

        <DataTable
          data={recentRunRows}
          loading={!runsLoaded}
          pageSize={8}
          enableColumnVisibility={false}
          emptyTitle="No task runs recorded yet"
          emptyDescription="Launch any task workflow or run the full audit pipeline to populate run logs."
          emptyAction={
            <Button variant="secondary" size="sm" asChild>
              <Link href="/tasks">Open Tasks</Link>
            </Button>
          }
          columns={[
            {
              accessorKey: "taskName",
              header: "Task",
              cell: ({ row }) => (
                <Link href={`/tasks?section=${encodeURIComponent(row.original.section)}`} className="font-medium text-text hover:text-link">
                  {row.original.taskName}
                </Link>
              ),
            },
            {
              accessorKey: "date",
              header: "Date",
              cell: ({ row }) => <span className="nums text-text-muted">{row.original.date}</span>,
            },
            {
              accessorKey: "status",
              header: "Status",
              cell: ({ row }) => {
                const s = row.original.status;
                const variant = s === "Done" ? "success" : s === "Flagged" ? "warning" : s === "Running" ? "notice" : "neutral";
                return <Badge variant={variant} dot>{s}</Badge>;
              },
            },
            {
              accessorKey: "outputUrl",
              header: "Output",
              cell: ({ row }) =>
                row.original.outputUrl ? (
                  <a href={row.original.outputUrl} target="_blank" rel="noreferrer" className="text-link hover:underline">
                    Open output
                  </a>
                ) : (
                  <span className="text-text-subtle">—</span>
                ),
            },
          ]}
        />
      </section>
    </div>
  );
}
