"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { PreExportQaResult } from "@/core/hospitality/qa-gate";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/index";

export function QaGatePanel({ qa }: { qa: PreExportQaResult }) {
  const badgeVariant =
    qa.status === "green" ? "success" : qa.status === "amber" ? "warning" : "error";
  const statusLabel =
    qa.status === "green"
      ? "QA PASSED — Ready for Export"
      : qa.status === "amber"
      ? "QA PASSED WITH PROVENANCE NOTICE"
      : "EXPORT BLOCKED — Fix QA Failure";

  return (
    <Card className="shadow-specular">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-heading">Automated Pre-Export QA Guardrails</CardTitle>
          <Badge variant={badgeVariant} dot>
            {statusLabel}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {qa.checks.map((c) => {
          const Icon =
            c.status === "green"
              ? CheckCircle2
              : c.status === "amber"
              ? AlertTriangle
              : ShieldAlert;
          const iconTone =
            c.status === "green"
              ? "text-success"
              : c.status === "amber"
              ? "text-warning"
              : "text-error";

          return (
            <div
              key={c.id}
              className="flex items-start gap-2.5 rounded-sm border border-border bg-surface-2 p-2.5"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-caption font-semibold text-text">{c.label}</div>
                <div className="mt-0.5 text-caption text-text-muted">{c.detail}</div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
