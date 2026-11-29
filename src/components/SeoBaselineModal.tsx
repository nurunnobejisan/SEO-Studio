"use client";

import * as React from "react";
import { Download, FileText, Play } from "lucide-react";
import { EmptyState, InlineAlert, PageHeader } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/index";
import { downloadBlobWithCountdown } from "@/lib/download-manager";

interface Props {
  defaultProperty?: { name?: string; url?: string };
  onClose: () => void;
  onCompleted?: () => void;
}

export function SeoBaselineModal({ defaultProperty, onClose, onCompleted }: Props) {
  const { auditReport, auditLoading, auditError, runFullWebsiteAudit } = useWorkspace();
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const propertyName = defaultProperty?.name?.trim() || auditReport?.domain || "Property";

  async function handleDownloadPptx() {
    if (!auditReport) return;
    setExportError(null);
    setExporting(true);
    try {
      const res = await fetch("/api/audit-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format: "pptx", report: auditReport }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || "PPTX export failed. Check that an audit exists and try again.");
      }
      const blob = await res.blob();
      downloadBlobWithCountdown(blob, `seo-baseline-${auditReport.domain || "report"}.pptx`, 3);
      onCompleted?.();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "PPTX export failed.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="SEO Baseline Export (PPTX)"
        description="Download a local PPTX baseline from measured audit data. Google Slides cloning is not used in self-hosted mode."
        breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Reports", href: "/reports" }, { label: "SEO Baseline Export" }]}
        secondaryActions={[{ label: "Close", onClick: onClose }]}
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Audit unavailable"
          description={`Could not load audit data. ${auditError}`}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}
      {exportError && (
        <InlineAlert
          variant="error"
          title="PPTX export failed"
          description={exportError}
          onRetry={() => void handleDownloadPptx()}
          retryLabel="Retry export"
        />
      )}

      {!auditReport ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" aria-hidden="true" />}
          title="Audit required before export"
          description="Run a website audit to generate measured baseline inputs for this PPTX export."
          action={
            <Button variant="primary" onClick={() => void runFullWebsiteAudit()} loading={auditLoading} icon={<Play className="h-4 w-4" aria-hidden="true" />}>
              Run audit
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Local PPTX baseline</CardTitle>
              <CardDescription>
                Exports measured audit results for {propertyName}. This self-hosted path does not clone Google Slides or require operator-only Google access.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              onClick={() => void handleDownloadPptx()}
              loading={exporting}
              icon={<Download className="h-4 w-4" aria-hidden="true" />}
            >
              Download PPTX
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <p className="text-caption text-text-muted" aria-live="polite">
              Export uses the latest measured audit report in this workspace.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}