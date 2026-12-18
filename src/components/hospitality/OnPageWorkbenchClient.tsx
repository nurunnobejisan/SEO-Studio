"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import {
  prepareCompsetsGapDeliverable,
  prepareHeadingStructureDeliverable,
  prepareImageOptimizationDeliverable,
  prepareInterpageLinkingDeliverable,
  prepareKeywordResearchDeliverable,
  prepareMenuAuditDeliverable,
  prepareTitleMetaDeliverable,
  prepareUspHeadlineDeliverable,
  type PreparedWorkbenchDeliverable,
} from "@/core/hospitality/onpage-local-engine";
import { useHospitalityStore } from "@/core/hospitality/store";
import type { InterpageTemplateFormat } from "@/core/hospitality/types";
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

type OnPageTabId =
  | "keyword-research"
  | "compset-gap"
  | "title-meta"
  | "usp-headlines"
  | "headings"
  | "menu-audit"
  | "interpage-linking"
  | "images";

const ONPAGE_TABS: Array<{ id: OnPageTabId; label: string; tag: string }> = [
  { id: "keyword-research", label: "#3 Keyword Research", tag: "XLSX" },
  { id: "compset-gap", label: "#4 Comp Set Gap", tag: "XLSX" },
  { id: "title-meta", label: "#6 Title & Meta (<=580/920px)", tag: "XLSX" },
  { id: "usp-headlines", label: "#7 USP & Headlines", tag: "DOCX" },
  { id: "headings", label: "#8 Headings (H1-H6)", tag: "XLSX" },
  { id: "menu-audit", label: "#9 Menu Audit (Opt)", tag: "XLSX" },
  { id: "interpage-linking", label: "#10 Interpage Linking", tag: "XLSX" },
  { id: "images", label: "#11 Image & ADA Alt", tag: "XLSX" },
];

export function OnPageWorkbenchClient() {
  const searchParams = useSearchParams();
  const { activeProperty, datasets, updateActiveProperty, recordDeliverableExport } =
    useHospitalityStore();

  const initialTab = (searchParams?.get("tab") as OnPageTabId | null) ?? "keyword-research";
  const [activeTab, setActiveTab] = React.useState<OnPageTabId>(
    ONPAGE_TABS.some((t) => t.id === initialTab) ? initialTab : "keyword-research"
  );
  const [exporting, setExporting] = React.useState(false);

  const deliverable: PreparedWorkbenchDeliverable = React.useMemo(() => {
    switch (activeTab) {
      case "keyword-research":
        return prepareKeywordResearchDeliverable(activeProperty, datasets);
      case "compset-gap":
        return prepareCompsetsGapDeliverable(activeProperty, datasets);
      case "title-meta":
        return prepareTitleMetaDeliverable(activeProperty, datasets);
      case "usp-headlines":
        return prepareUspHeadlineDeliverable(activeProperty, datasets);
      case "headings":
        return prepareHeadingStructureDeliverable(activeProperty, datasets);
      case "menu-audit":
        return prepareMenuAuditDeliverable(activeProperty, datasets);
      case "interpage-linking":
        return prepareInterpageLinkingDeliverable(activeProperty, datasets);
      case "images":
        return prepareImageOptimizationDeliverable(activeProperty, datasets);
    }
  }, [activeTab, activeProperty, datasets]);

  const handleExport = async () => {
    if (deliverable.qa.blocked) return;
    setExporting(true);
    try {
      const bytes = await deliverable.buildBinary();
      const mime =
        deliverable.format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      triggerBinaryDownload(deliverable.filename, bytes, mime);
      recordDeliverableExport(
        deliverable.deliverableNumber,
        deliverable.deliverableId,
        deliverable.filename,
        deliverable.qa.status
      );
    } finally {
      setExporting(false);
    }
  };

  const firstSheet = deliverable.sheets?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="On-Page SEO Workbench (/on-page — Tasks #3, #4, #6–#11)"
        description="Automated keyword clustering, comp-set gap analysis, SERP pixel validation, H1-H6 hierarchy auditing, optional menu audit, Marriott/Soft-Vanity interpage linking, and ADA alt-text optimization."
        primaryAction={
          <Button
            variant="primary"
            size="sm"
            loading={exporting}
            disabled={deliverable.qa.blocked || (activeTab === "menu-audit" && !activeProperty.optionalMenuAuditEnabled)}
            icon={<Download className="h-4 w-4" />}
            onClick={() => void handleExport()}
          >
            Export {deliverable.format.toUpperCase()} ({deliverable.filename})
          </Button>
        }
      />

      <PropertyRoutingBar />

      <Card className="shadow-specular">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="On-Page Deliverables">
            {ONPAGE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-sm px-3 py-1.5 text-caption font-medium transition-colors ${
                  activeTab === t.id
                    ? "bg-brand text-brand-fg"
                    : "border border-border bg-surface-2 text-text-muted hover:text-text"
                }`}
              >
                <span>{t.label}</span>
                <Badge variant="outline">{t.tag}</Badge>
              </button>
            ))}
          </div>

          {activeTab === "menu-audit" && (
            <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2">
              <span className="text-caption font-medium text-text">
                Optional Deliverable #9 Enabled for {activeProperty.name} ({activeProperty.nameCode})
              </span>
              <Switch
                checked={activeProperty.optionalMenuAuditEnabled}
                onCheckedChange={(v) => updateActiveProperty({ optionalMenuAuditEnabled: v })}
                aria-label="Enable optional Menu Audit deliverable"
              />
            </div>
          )}

          {activeTab === "interpage-linking" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface-2 px-3 py-2">
              <span className="text-caption font-medium text-text">
                Task #10 Template Format Toggle:
              </span>
              <div className="flex items-center gap-2">
                {(
                  [
                    { id: "marriott", label: "Marriott Interpage Linking Template" },
                    { id: "soft_vanity", label: "New Soft / Vanity Interpage Linking Template" },
                  ] as Array<{ id: InterpageTemplateFormat; label: string }>
                ).map((fmt) => (
                  <Button
                    key={fmt.id}
                    size="sm"
                    variant={
                      activeProperty.interpageTemplateFormat === fmt.id ? "primary" : "secondary"
                    }
                    onClick={() => updateActiveProperty({ interpageTemplateFormat: fmt.id })}
                  >
                    {fmt.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-heading">{deliverable.filename}</CardTitle>
              <CardDescription>
                Deterministic rule output — zero fabricated search volumes or rankings.
              </CardDescription>
            </div>
            <Badge variant="brand">Task #{deliverable.deliverableNumber}</Badge>
          </div>

          {firstSheet && (
            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full text-left text-table">
                <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                  <tr>
                    {firstSheet.headers.map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {firstSheet.rows.slice(0, 20).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-text">
                          {cell === null ? "—" : String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {deliverable.docSpec && (
            <div className="space-y-4 rounded-sm border border-border bg-surface-2 p-4">
              <div className="text-title font-semibold text-text">{deliverable.docSpec.title}</div>
              {deliverable.docSpec.sections.map((sec) => (
                <div key={sec.heading} className="space-y-2">
                  <div className="text-heading font-semibold text-text">{sec.heading}</div>
                  {sec.bullets && (
                    <ul className="space-y-1 text-caption text-text">
                      {sec.bullets.map((b, i) => (
                        <li key={i}>• {b}</li>
                      ))}
                    </ul>
                  )}
                  {sec.table && (
                    <div className="overflow-x-auto rounded-sm border border-border bg-surface">
                      <table className="w-full text-left text-table">
                        <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                          <tr>
                            {sec.table.headers.map((h) => (
                              <th key={h} className="px-3 py-2">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {sec.table.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((c, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 text-text">
                                  {String(c)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <QaGatePanel qa={deliverable.qa} />
    </div>
  );
}
