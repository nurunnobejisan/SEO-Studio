"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  GripVertical,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion, Reorder, useReducedMotion } from "motion/react";
import { Reveal, Spotlight } from "@/components/motion";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
} from "@/components/ui/index";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types";
import { summarizeSeverityCounts } from "@/lib/audit-view-model";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

interface ReportSectionItem {
  id: string;
  title: string;
  subtitle: string;
  included: boolean;
}

const DEFAULT_SECTIONS: ReportSectionItem[] = [
  {
    id: "executive",
    title: "Executive Health Summary",
    subtitle: "Overall health ring, crawl status, and executive recommendations.",
    included: true,
  },
  {
    id: "issues",
    title: "Prioritized Audit Issues",
    subtitle: "Critical, high, medium, and low findings sorted by traffic impact.",
    included: true,
  },
  {
    id: "crawling",
    title: "Crawlability & Indexation",
    subtitle: "robots.txt availability, sitemap discovery, and canonical alignment.",
    included: true,
  },
  {
    id: "geo",
    title: "GEO & AI Answer Readiness",
    subtitle: "llms.txt validation, structured JSON-LD entities, and citation clarity.",
    included: true,
  },
  {
    id: "guardrails",
    title: "Pixel Budgets & Brand Guardrails",
    subtitle: "SERP title/description pixel bounds and voice rule verification.",
    included: false,
  },
];

const EXPORT_STEPS = [
  "Locking verified audit snapshot",
  "Compiling section layout order",
  "Formatting client-ready tables",
  "Report package ready",
] as const;

export function ClientReportBuilder({
  propertyName,
  propertyDomain,
  auditReport,
  hasAudit,
}: {
  propertyName: string;
  propertyDomain: string;
  auditReport: FullWebsiteAuditReport | null;
  hasAudit: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const [sections, setSections] = React.useState<ReportSectionItem[]>(DEFAULT_SECTIONS);
  const [activeId, setActiveId] = React.useState<string>("executive");
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const [exportStep, setExportStep] = React.useState<number>(-1);
  const [exportDone, setExportDone] = React.useState(false);

  const includedSections = React.useMemo(
    () => sections.filter((s) => s.included),
    [sections]
  );

  const activeIndex = Math.max(
    0,
    includedSections.findIndex((s) => s.id === activeId)
  );
  const activeSection = includedSections[activeIndex] ?? sections[0];

  const counts = React.useMemo(
    () => summarizeSeverityCounts(auditReport),
    [auditReport]
  );

  function toggleSection(id: string, nextVal: boolean) {
    setSections((prev) => {
      const enabledCount = prev.filter((s) => s.included).length;
      if (!nextVal && enabledCount <= 1) return prev;
      return prev.map((s) => (s.id === id ? { ...s, included: nextVal } : s));
    });
  }

  function selectSection(id: string) {
    const nextIdx = includedSections.findIndex((s) => s.id === id);
    const curIdx = includedSections.findIndex((s) => s.id === activeId);
    setDirection(nextIdx >= curIdx ? 1 : -1);
    setActiveId(id);
  }

  function stepPreview(delta: 1 | -1) {
    if (includedSections.length === 0) return;
    const nextIdx = Math.max(0, Math.min(includedSections.length - 1, activeIndex + delta));
    setDirection(delta);
    setActiveId(includedSections[nextIdx].id);
  }

  React.useEffect(() => {
    if (exportStep < 0 || exportStep >= EXPORT_STEPS.length - 1) return;
    const timer = setTimeout(() => {
      setExportStep((s) => {
        const next = s + 1;
        if (next >= EXPORT_STEPS.length - 1) {
          setExportDone(true);
        }
        return next;
      });
    }, prefersReduced ? 120 : 380);
    return () => clearTimeout(timer);
  }, [exportStep, prefersReduced]);

  function startExport() {
    if (!hasAudit) return;
    setExportDone(false);
    setExportStep(0);
  }

  function downloadBrief() {
    const lines = [
      `# Client SEO & GEO Report — ${propertyName || propertyDomain || "Workspace Property"}`,
      `Domain: ${auditReport?.domain || propertyDomain || "—"}`,
      `Generated: ${new Date().toISOString()}`,
      `Health Score: ${auditReport?.overallScore ?? "Unmeasured"}/100`,
      "",
      ...includedSections.map((sec, idx) => `## ${idx + 1}. ${sec.title}\n${sec.subtitle}\n`),
    ].join("\n");
    const blob = new Blob([lines], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `client-report-brief-${auditReport?.domain || "site"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const exportPct =
    exportStep < 0
      ? 0
      : Math.round(((exportStep + 1) / EXPORT_STEPS.length) * 100);

  return (
    <Reveal>
      <Card className="glass-surface overflow-hidden">
        <CardHeader className="flex-wrap gap-3">
          <div>
            <CardTitle>Interactive Report Builder</CardTitle>
            <CardDescription>
              Drag sections into client presentation order, preview each slide live, and run the export sequence.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {hasAudit && (
              <Button variant="secondary" size="sm" asChild>
                <Link href="/reports/report-export">Full PPTX Export</Link>
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              disabled={!hasAudit || (exportStep >= 0 && !exportDone)}
              loading={exportStep >= 0 && !exportDone}
              onClick={startExport}
              icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Build export package
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-4">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Drag-and-drop section outline */}
            <div className="space-y-2.5 lg:col-span-5">
              <div className="flex items-center justify-between text-caption text-text-muted">
                <span>Report sections ({includedSections.length} included)</span>
                <span>Drag to reorder</span>
              </div>
              <Reorder.Group
                axis="y"
                values={sections}
                onReorder={setSections}
                className="space-y-2"
              >
                {sections.map((section) => {
                  const isActive = activeSection.id === section.id;
                  return (
                    <Reorder.Item
                      key={section.id}
                      value={section}
                      transition={MOTION_SPRINGS.reorder}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 transition-colors duration-micro",
                        isActive
                          ? "border-brand/60 bg-brand-soft/40 shadow-glow"
                          : "border-border bg-surface/80 hover:border-border-strong"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => selectSection(section.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <GripVertical
                          className="h-4 w-4 shrink-0 cursor-grab text-text-subtle active:cursor-grabbing"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-body font-medium text-text">
                            {section.title}
                          </p>
                          <p className="truncate text-caption text-text-muted">
                            {section.subtitle}
                          </p>
                        </div>
                      </button>
                      <Switch
                        checked={section.included}
                        onCheckedChange={(checked) => toggleSection(section.id, checked)}
                        aria-label={`Include ${section.title}`}
                      />
                    </Reorder.Item>
                  );
                })}
              </Reorder.Group>
            </div>

            {/* Right: Live Page-Turn Slide Preview */}
            <div className="space-y-3 lg:col-span-7">
              <div className="flex items-center justify-between">
                <span className="nums text-caption font-medium text-text-muted">
                  Slide {activeIndex + 1} of {Math.max(1, includedSections.length)}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={activeIndex <= 0}
                    onClick={() => stepPreview(-1)}
                    aria-label="Previous section preview"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={activeIndex >= includedSections.length - 1}
                    onClick={() => stepPreview(1)}
                    aria-label="Next section preview"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <div className="relative min-h-[220px] overflow-hidden rounded-md border border-border bg-surface p-5 shadow-panel">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeSection.id}
                    initial={
                      prefersReduced
                        ? { opacity: 0 }
                        : { opacity: 0, x: direction * 20 }
                    }
                    animate={{ opacity: 1, x: 0 }}
                    exit={
                      prefersReduced
                        ? { opacity: 0 }
                        : { opacity: 0, x: -direction * 20 }
                    }
                    transition={{
                      duration: MOTION_DURATIONS.component,
                      ease: MOTION_EASINGS.reveal,
                    }}
                    className="space-y-4"
                  >
                    <Spotlight className="rounded-md border border-border/70 bg-surface-2/50 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-caption font-medium uppercase tracking-wider text-brand">
                            {propertyName || propertyDomain || "Client Property"}
                          </p>
                          <h3 className="mt-1 font-display text-heading font-semibold text-text">
                            {activeSection.title}
                          </h3>
                        </div>
                        <Badge variant={hasAudit ? "success" : "neutral"} dot>
                          {hasAudit ? "Measured Snapshot" : "Awaiting Audit"}
                        </Badge>
                      </div>
                      <p className="mt-2 text-body text-text-muted">
                        {activeSection.subtitle}
                      </p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-sm border border-border bg-surface p-3">
                          <span className="text-caption text-text-muted">Overall Score</span>
                          <p className="nums font-display text-title font-semibold text-text">
                            {auditReport ? `${auditReport.overallScore}/100` : "—"}
                          </p>
                        </div>
                        <div className="rounded-sm border border-border bg-surface p-3">
                          <span className="text-caption text-text-muted">Critical Errors</span>
                          <p className="nums font-display text-title font-semibold text-error-fg">
                            {counts.errors ?? "—"}
                          </p>
                        </div>
                        <div className="rounded-sm border border-border bg-surface p-3">
                          <span className="text-caption text-text-muted">Sitemaps</span>
                          <p className="nums font-display text-title font-semibold text-text">
                            {auditReport ? auditReport.crawlability.discoveredSitemaps.length : "—"}
                          </p>
                        </div>
                      </div>
                    </Spotlight>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          {/* Export Progress Sequence */}
          {exportStep >= 0 && (
            <div
              className={cn(
                "space-y-3 rounded-md border p-4 transition-colors duration-component",
                exportDone
                  ? "border-success/50 bg-success-soft/30"
                  : "border-border bg-surface-2/60"
              )}
              role="status"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {exportDone ? (
                    <CheckCircle2 className="h-4 w-4 text-success-fg" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4 text-brand" aria-hidden="true" />
                  )}
                  <span className="text-body font-semibold text-text">
                    {exportDone ? "Client brief verified and ready" : EXPORT_STEPS[exportStep]}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="nums text-caption font-semibold text-text">{exportPct}%</span>
                  {exportDone && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={downloadBrief}
                      icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Download brief (.md)
                    </Button>
                  )}
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                <motion.div
                  className={cn(
                    "h-full origin-left rounded-full",
                    exportDone ? "bg-success" : "accent-gradient-bg"
                  )}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: exportPct / 100 }}
                  transition={MOTION_SPRINGS.interactive}
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-4">
                {EXPORT_STEPS.map((label, idx) => {
                  const done = idx <= exportStep;
                  return (
                    <div
                      key={label}
                      className={cn(
                        "flex items-center gap-1.5 text-caption",
                        done ? "font-medium text-text" : "text-text-subtle"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px]",
                          done
                            ? "border-success bg-success text-brand-fg"
                            : "border-border bg-surface"
                        )}
                      >
                        {done ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : idx + 1}
                      </span>
                      <span className="truncate">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </Reveal>
  );
}
