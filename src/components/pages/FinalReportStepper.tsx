"use client";

import * as React from "react";
import { Badge } from "@/components/ui/index";
import { cn } from "@/lib/utils";

export type FinalReportStepStatus = "ready" | "coming-soon";

export interface FinalReportStep {
  id: string;
  title: string;
  status: FinalReportStepStatus;
}

/**
 * Single source of truth for the Final SEO/GEO Project Report delivery flow.
 * Enable a step by flipping its `status` to "ready" — the stepper and the task
 * runner dependency checks pick it up from here.
 */
export const FINAL_REPORT_STEPS: FinalReportStep[] = [
  { id: "compile-deliverables", title: "Compile deliverables", status: "ready" },
  { id: "wins-and-results-summary", title: "Wins and results summary", status: "coming-soon" },
  { id: "visual-deck-pdf", title: "Visual deck / PDF", status: "coming-soon" },
  { id: "review-approval", title: "Review and approval", status: "coming-soon" },
  { id: "client-handoff", title: "Client handoff", status: "coming-soon" },
];

export interface FinalReportStepperProps {
  steps?: FinalReportStep[];
  activeStepId?: string;
  onSelectStep?: (stepId: string) => void;
}

const STEP_ORDER: Record<string, number> = {
  "compile-deliverables": 1,
  "wins-and-results-summary": 2,
  "visual-deck-pdf": 3,
  "review-approval": 4,
  "client-handoff": 5,
};

export function FinalReportStepper({
  steps = FINAL_REPORT_STEPS,
  activeStepId,
  onSelectStep,
}: FinalReportStepperProps) {
  const activeStep =
    steps.find((step) => step.id === activeStepId && step.status === "ready") ??
    steps.find((step) => step.status === "ready") ??
    steps[0];

  return (
    <ol
      data-testid="final-report-stepper"
      className="flex flex-wrap items-center gap-2"
      aria-label="Final SEO/GEO Project Report steps"
    >
      {steps.map((step, index) => {
        const stepNumber = STEP_ORDER[step.id] ?? index + 1;
        const isActive = step.id === activeStep?.id;
        const comingSoon = step.status === "coming-soon";

        const content = (
          <>
            <span
              aria-hidden="true"
              className={cn(
                "flex h-5 w-5 items-center justify-center rounded-full text-caption font-bold",
                isActive ? "bg-brand text-brand-fg" : "bg-surface-2 text-text-muted",
              )}
            >
              {stepNumber}
            </span>
            <span className="text-body text-text">{step.title}</span>
            {comingSoon && (
              <Badge variant="neutral" className="ml-1">
                Coming soon
              </Badge>
            )}
          </>
        );

        if (comingSoon) {
          return (
            <li key={step.id} className="flex items-center gap-2">
              <button
                type="button"
                disabled
                aria-disabled="true"
                tabIndex={-1}
                className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-body text-text-muted opacity-60"
              >
                {content}
              </button>
              {index < steps.length - 1 && <span aria-hidden="true" className="text-text-subtle">→</span>}
            </li>
          );
        }

        return (
          <li key={step.id} className="flex items-center gap-2">
            <button
              type="button"
              disabled={false}
              aria-current={isActive ? "step" : undefined}
              onClick={() => onSelectStep?.(step.id)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-sm border px-3 py-2 text-body focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
                isActive
                  ? "border-brand bg-brand-soft text-text"
                  : "border-border bg-surface text-text hover:border-border-strong",
              )}
            >
              {content}
            </button>
            {index < steps.length - 1 && <span aria-hidden="true" className="text-text-subtle">→</span>}
          </li>
        );
      })}
    </ol>
  );
}
