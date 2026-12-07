"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Info, Wrench } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Spotlight } from "@/components/motion";
import { LottieScene } from "@/components/motion/LottieScene";
import { Badge, Button, Card } from "@/components/ui/index";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS, STAGGER_CONFIG } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

export type DetailedSeverity = "critical" | "high" | "medium" | "low";

export interface EnrichedAuditIssue {
  id: string;
  dimensionId: string;
  dimensionLabel: string;
  title: string;
  severity: DetailedSeverity;
  legacySeverity: "error" | "warning" | "notice";
  pagesCount: number;
  fixedCount: number;
  newCount: number;
  impactScore: number;
  effort: "low" | "medium" | "high";
  whatIsWrong: string;
  whyItMatters: string;
  howToFixSteps: string[];
  codeSnippet: string;
  affectedUrls: string[];
  viewAllHref?: string;
}

const SEVERITY_META: Record<
  DetailedSeverity,
  {
    label: string;
    badgeVariant: "error" | "warning" | "notice" | "success";
    icon: React.ComponentType<{ className?: string }>;
    glowClass: string;
    textClass: string;
    barClass: string;
  }
> = {
  critical: {
    label: "Critical",
    badgeVariant: "error",
    icon: AlertCircle,
    glowClass: "hover:border-error/50 hover:shadow-2",
    textClass: "text-error-fg",
    barClass: "bg-error",
  },
  high: {
    label: "High",
    badgeVariant: "warning",
    icon: AlertTriangle,
    glowClass: "hover:border-high/50 hover:shadow-2",
    textClass: "text-high-fg",
    barClass: "bg-high",
  },
  medium: {
    label: "Medium",
    badgeVariant: "warning",
    icon: AlertTriangle,
    glowClass: "hover:border-warning/50 hover:shadow-2",
    textClass: "text-warning-fg",
    barClass: "bg-warning",
  },
  low: {
    label: "Low",
    badgeVariant: "notice",
    icon: Info,
    glowClass: "hover:border-notice/50 hover:shadow-2",
    textClass: "text-notice-fg",
    barClass: "bg-notice",
  },
};

function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark key={idx} className="rounded-sm bg-brand-soft px-0.5 text-text">
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export function IssueCardList({
  items,
  searchQuery,
  resolvedIds,
  hasReport,
  onInspect,
  onClearFilters,
  onRunAudit,
}: {
  items: EnrichedAuditIssue[];
  searchQuery: string;
  resolvedIds: Set<string>;
  hasReport: boolean;
  onInspect: (issue: EnrichedAuditIssue) => void;
  onClearFilters: () => void;
  onRunAudit: () => void;
}) {
  const prefersReduced = useReducedMotion();
  const [expandedId, setExpandedId] = React.useState<string | null>(items[0]?.id ?? null);

  if (items.length === 0) {
    return (
      <Card className="p-8 text-center">
        <LottieScene variant={hasReport ? "empty-search" : "empty-passed"} size={92} />
        <h2 className="mt-3 text-heading text-text">
          {hasReport ? "No matching issues" : "Run a website audit first"}
        </h2>
        <p className="mx-auto mt-1.5 max-w-[54ch] text-body text-text-muted">
          {hasReport
            ? "All checks in this category and filter selection passed or were resolved."
            : "Run an audit on the active property to populate crawling, indexing, content, and GEO diagnostics."}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {hasReport ? (
            <Button variant="secondary" size="sm" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={onRunAudit}>
              Run audit
            </Button>
          )}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-3" role="list" aria-label="Audit issue cards">
      <AnimatePresence initial={false}>
        {items.map((item, idx) => {
          const meta = SEVERITY_META[item.severity];
          const Icon = meta.icon;
          const isExpanded = expandedId === item.id;
          const isResolved = resolvedIds.has(item.id);
          const delay = idx < STAGGER_CONFIG.maxItems ? idx * 0.045 : 0;

          return (
            <motion.div
              key={item.id}
              layout={!prefersReduced}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{
                layout: MOTION_SPRINGS.reorder,
                duration: MOTION_DURATIONS.component,
                delay,
                ease: MOTION_EASINGS.reveal,
              }}
              role="listitem"
            >
              <Card
                className={cn(
                  "overflow-hidden transition-[border-color,box-shadow,transform] duration-fast ease-telemetry",
                  !prefersReduced && "hover:-translate-y-0.5",
                  meta.glowClass,
                  isResolved && "border-success/40 bg-success-soft/40",
                )}
              >
                <Spotlight tone={item.severity === "critical" ? "error" : item.severity === "high" ? "high" : item.severity === "medium" ? "warning" : "notice"}>
                  <div className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-border bg-surface-2",
                            isResolved ? "text-success-fg" : meta.textClass,
                          )}
                        >
                          {isResolved ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={isResolved ? "success" : meta.badgeVariant} dot>
                              {isResolved ? "Resolved" : meta.label}
                            </Badge>
                            <span className="text-caption font-medium text-text-muted">
                              {item.dimensionLabel}
                            </span>
                            <Badge variant="neutral">Effort: {item.effort}</Badge>
                          </div>

                          <h3 className={cn("text-heading text-text", isResolved && "line-through opacity-75")}>
                            <HighlightText text={item.title} query={searchQuery} />
                          </h3>

                          <p className="line-clamp-2 max-w-[74ch] text-body text-text-muted">
                            <HighlightText text={item.whatIsWrong} query={searchQuery} />
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="hidden text-right sm:block">
                          <p className="nums text-caption font-semibold text-text">
                            {item.pagesCount.toLocaleString()} {item.pagesCount === 1 ? "URL" : "URLs"}
                          </p>
                          <div className="mt-1 flex items-center gap-1.5" title={`Impact ${item.impactScore}%`}>
                            <span className="text-caption text-text-muted">Impact</span>
                            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2">
                              <span
                                className={cn("block h-full rounded-full", meta.barClass)}
                                style={{ width: `${item.impactScore}%` }}
                              />
                            </span>
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onInspect(item)}
                          icon={<Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          Inspect fix
                        </Button>

                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : item.id)}
                          aria-label={isExpanded ? "Collapse issue details" : "Expand issue details"}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-text-muted hover:bg-surface-2 hover:text-text"
                        >
                          <ChevronDown
                            className={cn(
                              "h-4 w-4 transition-transform duration-fast ease-telemetry",
                              isExpanded && "rotate-180",
                            )}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: "auto" }}
                          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                          transition={{ duration: MOTION_DURATIONS.component, ease: MOTION_EASINGS.reveal }}
                          className="overflow-hidden"
                        >
                          <div className="mt-4 space-y-4 border-t border-border pt-4">
                            <div className="grid gap-3 md:grid-cols-3">
                              <div className="rounded-sm border border-error/20 bg-error-soft p-3.5">
                                <p className="text-caption font-semibold text-error-fg">What is wrong</p>
                                <p className="mt-1 text-body text-text">{item.whatIsWrong}</p>
                              </div>
                              <div className="rounded-sm border border-warning/25 bg-warning-soft p-3.5">
                                <p className="text-caption font-semibold text-warning-fg">Why it matters</p>
                                <p className="mt-1 text-body text-text">{item.whyItMatters}</p>
                              </div>
                              <div className="rounded-sm border border-success/20 bg-success-soft p-3.5">
                                <p className="text-caption font-semibold text-success-fg">How to fix</p>
                                <ol className="mt-1 list-decimal space-y-1 pl-4 text-body text-text">
                                  {item.howToFixSteps.map((step, stepIdx) => (
                                    <li key={stepIdx}>{step}</li>
                                  ))}
                                </ol>
                              </div>
                            </div>

                            {item.affectedUrls.length > 0 && (
                              <div className="rounded-sm border border-border bg-surface-2/80 p-3">
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-overline uppercase text-text-muted">
                                    Affected URLs ({item.affectedUrls.length})
                                  </span>
                                  {item.viewAllHref && (
                                    <Link
                                      href={item.viewAllHref}
                                      className="text-caption font-medium text-link hover:underline"
                                    >
                                      Inspect in Crawled Pages &rarr;
                                    </Link>
                                  )}
                                </div>
                                <ul className="space-y-1 font-mono text-caption text-text-muted">
                                  {item.affectedUrls.slice(0, 10).map((url) => (
                                    <li key={url} className="truncate">
                                      {url}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </Spotlight>
              </Card>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
