"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import {
  Badge,
  Button,
  Checkbox,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/index";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";
import type { EnrichedAuditIssue } from "./IssueCardList";

export function IssueDetailDrawer({
  issue,
  open,
  resolved,
  onOpenChange,
  onToggleResolved,
}: {
  issue: EnrichedAuditIssue | null;
  open: boolean;
  resolved: boolean;
  onOpenChange: (open: boolean) => void;
  onToggleResolved: (issueId: string) => void;
}) {
  const prefersReduced = useReducedMotion();
  const [checkedSteps, setCheckedSteps] = React.useState<Set<number>>(new Set());
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    setCheckedSteps(new Set());
    setCopied(false);
  }, [issue?.id]);

  if (!issue) return null;

  const totalSteps = Math.max(1, issue.howToFixSteps.length);
  const progressPct = Math.round((checkedSteps.size / totalSteps) * 100);

  function copySnippet() {
    if (!issue) return;
    void navigator.clipboard.writeText(issue.codeSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="max-w-xl overflow-y-auto">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                resolved
                  ? "success"
                  : issue.severity === "critical"
                    ? "error"
                    : issue.severity === "low"
                      ? "notice"
                      : "warning"
              }
              dot
            >
              {resolved ? "Resolved" : issue.severity.toUpperCase()}
            </Badge>
            <Badge variant="neutral">{issue.dimensionLabel}</Badge>
            <Badge variant="neutral">Effort: {issue.effort}</Badge>
          </div>
          <SheetTitle className="mt-1">{issue.title}</SheetTitle>
          <SheetDescription>{issue.whatIsWrong}</SheetDescription>
        </SheetHeader>

        <div className="space-y-5 p-5">
          {/* Why it matters */}
          <div className="rounded-sm border border-border bg-surface-2/70 p-4">
            <p className="text-overline uppercase text-text-muted">Why it matters</p>
            <p className="mt-1.5 text-body text-text">{issue.whyItMatters}</p>
          </div>

          {/* Interactive How-to-Fix Stepper */}
          <div className="space-y-3 rounded-sm border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-heading text-text">How to fix</p>
              <span className="nums text-caption font-medium text-text-muted">
                {checkedSteps.size} / {totalSteps} steps
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                animate={{ width: `${progressPct}%` }}
                transition={MOTION_SPRINGS.interactive}
                className="accent-gradient-bg h-full rounded-full"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              {issue.howToFixSteps.map((stepText, idx) => {
                const done = checkedSteps.has(idx);
                return (
                  <label
                    key={idx}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors duration-fast ease-telemetry",
                      done ? "border-success/35 bg-success-soft/50" : "border-border bg-surface-2/50 hover:border-border-strong",
                    )}
                  >
                    <Checkbox
                      checked={done}
                      onCheckedChange={(checked) => {
                        const next = new Set(checkedSteps);
                        if (checked) next.add(idx);
                        else next.delete(idx);
                        setCheckedSteps(next);
                      }}
                    />
                    <span className={cn("text-body text-text", done && "line-through opacity-75")}>
                      {idx + 1}. {stepText}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Implementation Snippet */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-overline uppercase text-text-muted">Recommended implementation snippet</p>
              <Button size="sm" variant="secondary" onClick={copySnippet}>
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy snippet
                  </>
                )}
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-sm border border-border bg-sidebar p-3.5 font-mono text-caption text-sidebar-text">
              <code>{issue.codeSnippet}</code>
            </pre>
          </div>

          {/* Affected URLs */}
          {issue.affectedUrls.length > 0 && (
            <div className="space-y-2">
              <p className="text-overline uppercase text-text-muted">
                Affected URLs ({issue.affectedUrls.length})
              </p>
              <ul className="space-y-1 rounded-sm border border-border bg-surface-2/60 p-3 font-mono text-caption text-text-muted">
                {issue.affectedUrls.map((url) => (
                  <li key={url} className="truncate">
                    {url}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <SheetFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <motion.div
            animate={resolved && !prefersReduced ? { scale: [1, 1.03, 1] } : undefined}
            transition={{ duration: MOTION_DURATIONS.component, ease: MOTION_EASINGS.reveal }}
          >
            <Button
              variant={resolved ? "secondary" : "primary"}
              onClick={() => onToggleResolved(issue.id)}
              className={cn(resolved && "border-success/40 bg-success-soft text-success-fg")}
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  opacity={resolved ? 1 : 0.45}
                />
                <motion.path
                  d="M6.2 10.3L8.8 12.9L13.8 7.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={false}
                  animate={{ pathLength: resolved ? 1 : 0, opacity: resolved ? 1 : 0 }}
                  transition={{ duration: MOTION_DURATIONS.component, ease: MOTION_EASINGS.reveal }}
                />
              </svg>
              <span>{resolved ? "Resolved" : "Mark resolved"}</span>
            </Button>
          </motion.div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
