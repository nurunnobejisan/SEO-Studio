"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Download, FileText, Play } from "lucide-react";
import { EmptyState, InlineAlert, PageHeader } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Button, Skeleton } from "@/components/ui/index";
import { downloadBlobWithCountdown } from "@/lib/download-manager";

const ExecutivePitchDeckModal = dynamic(
  () => import("@/components/ExecutivePitchDeckModal").then((m) => m.ExecutivePitchDeckModal),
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
    description: "Google Slides baseline cloning is not available in self-hosted mode. Use a local PPTX export instead.",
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

  async function downloadAuditPptx() {
    if (!auditReport) return;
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
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Reports", href: "/reports" },
          { label: meta.title },
        ]}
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
        <EmptyState
          icon={<Download className="h-5 w-5" aria-hidden="true" />}
          title="Use local PPTX export in self-hosted mode"
          description="Google Slides cloning is not available in the default self-hosted path. Download a local PPTX report from your measured audit instead."
          action={
            <Button
              variant="primary"
              onClick={() => void downloadAuditPptx().catch(() => undefined)}
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
            >
              Download PPTX
            </Button>
          }
        />
      ) : reportType === "report-export" ? (
        <EmptyState
          icon={<Download className="h-5 w-5" aria-hidden="true" />}
          title="Export measured audit report"
          description="Download a local PPTX generated from the latest audit in this workspace."
          action={
            <Button
              variant="primary"
              onClick={() => void downloadAuditPptx().catch(() => undefined)}
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
            >
              Download PPTX
            </Button>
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