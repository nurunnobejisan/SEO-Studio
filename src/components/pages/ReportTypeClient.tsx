"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, FileText, Play } from "lucide-react";
import { EmptyState, InlineAlert, PageHeader } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Skeleton } from "@/components/ui/index";
import { downloadBlobWithCountdown } from "@/lib/download-manager";

const ExecutivePitchDeckModal = dynamic(
  () => import("@/components/ExecutivePitchDeckModal").then((m) => m.ExecutivePitchDeckModal),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);
const SeoBaselineModal = dynamic(
  () => import("@/components/SeoBaselineModal").then((m) => m.SeoBaselineModal),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);
const SeoVisibilityReportModal = dynamic(
  () => import("@/components/SeoVisibilityReportModal").then((m) => m.SeoVisibilityReportModal),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);
const SlideDeckPreview = dynamic(
  () => import("@/components/SlideDeckPreview").then((m) => m.SlideDeckPreview),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);
const ExecutiveMemoModal = dynamic(
  () => import("@/components/ExecutiveMemoModal").then((m) => m.ExecutiveMemoModal),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);
const ClientEmailDispatcher = dynamic(
  () => import("@/components/ClientEmailDispatcher").then((m) => m.ClientEmailDispatcher),
  { loading: () => <Skeleton className="h-80 w-full" /> }
);

const TYPE_META: Record<string, { title: string; description: string }> = {
  deck: {
    title: "Executive Pitch Deck (PDF)",
    description: "White-label 2-page GM pitch deck template ready to print or export.",
  },
  pptx: {
    title: "SEO Visibility Deck (PPTX)",
    description: "Downloadable PowerPoint deliverable for client reviews.",
  },
  preview: {
    title: "Slide Deck Preview",
    description: "Preview generated slides before exporting.",
  },
  "report-export": {
    title: "Audit Report Export (PPTX)",
    description: "Download a local PPTX report from your latest measured audit.",
  },
  memo: {
    title: "Executive Memo",
    description: "Concise executive strategy memo.",
  },
  email: {
    title: "Client Email Dispatcher",
    description: "Client summary email composer with report context.",
  },
  slides: {
    title: "SEO Baseline Deck (PPTX)",
    description: "Baseline decks are exported locally as PPTX; no third-party deck service is used.",
  },
};

export function ReportTypeClient({ reportType }: { reportType: string }) {
  const router = useRouter();
  const { activeProperty, refreshRuns, auditReport, auditLoading, auditError, runFullWebsiteAudit } = useWorkspace();
  const meta = TYPE_META[reportType] ?? {
    title: "Deliverable",
    description: "Generate a client-ready deliverable from measured audit data.",
  };
  const hasAudit = Boolean(auditReport);
  const [exportState, setExportState] = React.useState<"idle" | "exporting" | "done">("idle");

  async function downloadAuditPptx() {
    if (!auditReport) return;
    setExportState("exporting");
    try {
      const res = await fetch("/api/audit-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "pptx", report: auditReport }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "PPTX export failed. Run an audit and try again.");
      }
      const blob = await res.blob();
      const name = `seo-audit-${auditReport.domain || "report"}.pptx`;
      downloadBlobWithCountdown(blob, name, 3);
      setExportState("done");
    } catch (err) {
      setExportState("idle");
      throw err;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        secondaryActions={[{ label: "All Deliverables", href: "/reports" }]}
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Audit unavailable"
          description={`Could not load audit data. ${auditError}`}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}

      {!hasAudit ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" aria-hidden="true" />}
          title="Audit required before generating"
          description="Run a website audit to create measured inputs for this deliverable."
          action={
            <Button variant="primary" onClick={() => void runFullWebsiteAudit()} loading={auditLoading} icon={<Play className="h-4 w-4" aria-hidden="true" />}>
              Run audit
            </Button>
          }
        />
      ) : reportType === "deck" ? (
        <ExecutivePitchDeckModal
          property={activeProperty}
          onClose={() => router.push("/reports")}
          onOpenEmail={() => router.push("/reports/email")}
        />
      ) : reportType === "pptx" ? (
        <SeoVisibilityReportModal
          defaultProperty={activeProperty}
          onCompleted={() => void refreshRuns()}
          onClose={() => router.push("/reports")}
        />
      ) : reportType === "slides" ? (
        <SeoBaselineModal
          defaultProperty={activeProperty}
          onCompleted={() => void refreshRuns()}
          onClose={() => router.push("/reports")}
        />
      ) : reportType === "report-export" ? (
        <EmptyState
          icon={
            exportState === "done" ? (
              <CheckCircle2 className="h-5 w-5 text-success-fg" aria-hidden="true" />
            ) : (
              <Download className="h-5 w-5" aria-hidden="true" />
            )
          }
          title={exportState === "done" ? "PPTX export complete" : "Export measured audit report"}
          description="Download a local PPTX generated from the latest audit in this workspace."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                loading={exportState === "exporting"}
                onClick={() => void downloadAuditPptx().catch(() => undefined)}
                icon={<Download className="h-4 w-4" aria-hidden="true" />}
              >
                {exportState === "done" ? "Download PPTX again" : "Download PPTX"}
              </Button>
              {exportState === "done" && (
                <Badge variant="success" dot>
                  Download triggered
                </Badge>
              )}
            </div>
          }
        />
      ) : reportType === "preview" ? (
        <SlideDeckPreview
          propertyName={activeProperty.name}
          propertyCity={activeProperty.city}
          propertyState={activeProperty.state}
          onDownloadPptx={() => router.push("/reports/report-export")}
        />
      ) : reportType === "memo" ? (
        <ExecutiveMemoModal
          property={activeProperty}
          onOpenEmail={() => router.push("/reports/email")}
        />
      ) : reportType === "email" ? (
        <ClientEmailDispatcher
          propertyName={activeProperty.name}
          propertyCity={activeProperty.city}
          propertyState={activeProperty.state}
        />
      ) : (
        <InlineAlert
          variant="warning"
          title="Unknown deliverable"
          description="This deliverable type is not available. Choose a deliverable from the reports gallery."
        />
      )}
    </div>
  );
}