"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Download, FileSpreadsheet } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import type { PreparedWorkbenchDeliverable } from "@/core/hospitality/onpage-local-engine";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  buildOutreachMailMergeCsv,
  filterCompetitorBacklinksAs6,
  prepareBacklinkExecutionDeliverable,
  prepareCompetitorsBacklinkDeliverable,
  prepareEmailOutreachDeliverable,
  prepareGbpPostingsDeliverable,
  preparePrDistro2027Deliverable,
  prepareStrategyListDeliverable,
} from "@/core/hospitality/technical-offpage-engine";
import type { BacklinkExecutionStatus } from "@/core/hospitality/types";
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

type OffPageTabId =
  | "strategy-list"
  | "outreach"
  | "gbp-posts"
  | "pr-distro"
  | "backlink-cleaner"
  | "execution-tracker";

const OFFPAGE_TABS: Array<{ id: OffPageTabId; label: string; tag: string }> = [
  { id: "strategy-list", label: "#17 Strategy List", tag: "XLSX" },
  { id: "outreach", label: "#18 Outreach Mail-Merge", tag: "DOCX/CSV" },
  { id: "gbp-posts", label: "#19 GBP Postings (Opt)", tag: "XLSX" },
  { id: "pr-distro", label: "#20 2027 PR Distro", tag: "DOCX" },
  { id: "backlink-cleaner", label: "#21 Backlinks (AS 6+)", tag: "XLSX" },
  { id: "execution-tracker", label: "#22 Execution Tracker", tag: "XLSX" },
];

const STATUS_OPTIONS: BacklinkExecutionStatus[] = ["Completed", "Awaiting", "Declined", "Paid"];

export function OffPageWorkbenchClient() {
  const searchParams = useSearchParams();
  const {
    activeProperty,
    datasets,
    updateActiveProperty,
    updateBacklinkStatus,
    recordDeliverableExport,
  } = useHospitalityStore();

  const initialTab = (searchParams?.get("tab") as OffPageTabId | null) ?? "strategy-list";
  const [activeTab, setActiveTab] = React.useState<OffPageTabId>(
    OFFPAGE_TABS.some((t) => t.id === initialTab) ? initialTab : "strategy-list"
  );
  const [exporting, setExporting] = React.useState(false);

  const deliverable: PreparedWorkbenchDeliverable = React.useMemo(() => {
    switch (activeTab) {
      case "strategy-list":
        return prepareStrategyListDeliverable(activeProperty, datasets);
      case "outreach":
        return prepareEmailOutreachDeliverable(activeProperty);
      case "gbp-posts":
        return prepareGbpPostingsDeliverable(activeProperty);
      case "pr-distro":
        return preparePrDistro2027Deliverable(activeProperty);
      case "backlink-cleaner":
        return prepareCompetitorsBacklinkDeliverable(activeProperty, datasets);
      case "execution-tracker":
        return prepareBacklinkExecutionDeliverable(activeProperty, datasets);
    }
  }, [activeTab, activeProperty, datasets]);

  const { qualified: as6Prospects, strippedCount } = React.useMemo(
    () => filterCompetitorBacklinksAs6(datasets.backlinks),
    [datasets.backlinks]
  );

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

  const handleExportMailMergeCsv = () => {
    const csv = buildOutreachMailMergeCsv(activeProperty);
    const bytes = new TextEncoder().encode(csv);
    triggerBinaryDownload(
      `Email Outreach Mail-Merge - ${activeProperty.name}.csv`,
      bytes,
      "text/csv;charset=utf-8"
    );
  };

  const firstSheet = deliverable.sheets?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Off-Page SEO & Digital PR Workbench (/off-page — Tasks #17–#22)"
        description="Internal Kickoff & Strategy List, Personalized Mail-Merge Formatter, Optional Monthly GBP Post Generator, 2027 AP-Style PR Distro Drafter, Strict AS 6+ Backlink Cleaner, and Execution Tracker."
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "outreach" && (
              <Button
                variant="secondary"
                size="sm"
                icon={<FileSpreadsheet className="h-4 w-4" />}
                onClick={handleExportMailMergeCsv}
              >
                Export Mail-Merge CSV
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              loading={exporting}
              disabled={
                deliverable.qa.blocked ||
                (activeTab === "gbp-posts" && !activeProperty.optionalGbpEnabled)
              }
              icon={<Download className="h-4 w-4" />}
              onClick={() => void handleExport()}
            >
              Export {deliverable.format.toUpperCase()} ({deliverable.filename})
            </Button>
          </div>
        }
      />

      <PropertyRoutingBar />

      <Card className="shadow-specular">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Off-Page Deliverables">
            {OFFPAGE_TABS.map((t) => (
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

          {activeTab === "gbp-posts" && (
            <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2">
              <span className="text-caption font-medium text-text">
                Optional Deliverable #19 (Monthly GBP Postings) Enabled
              </span>
              <Switch
                checked={activeProperty.optionalGbpEnabled}
                onCheckedChange={(v) => updateActiveProperty({ optionalGbpEnabled: v })}
                aria-label="Enable optional GBP Postings deliverable"
              />
            </div>
          )}

          {activeTab === "backlink-cleaner" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface-2 px-3 py-2 text-caption">
              <span className="font-medium text-text">
                Strict Authority Score Gate: AS &gt;= 6 Enforced
              </span>
              <div className="flex items-center gap-2">
                <Badge variant="success">{as6Prospects.length} Qualified (AS &gt;= 6)</Badge>
                <Badge variant="warning">{strippedCount} Stripped (AS &lt; 6)</Badge>
              </div>
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {activeTab === "execution-tracker" ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                {STATUS_OPTIONS.map((st) => (
                  <div
                    key={st}
                    className="rounded-sm border border-border bg-surface-2 p-3"
                  >
                    <div className="text-caption text-text-muted">{st}</div>
                    <div className="mt-1 text-title font-bold text-text">
                      {as6Prospects.filter((b) => b.status === st).length}
                    </div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto rounded-sm border border-border">
                <table className="w-full text-left text-table">
                  <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                    <tr>
                      <th className="px-3 py-2">Referring Domain</th>
                      <th className="px-3 py-2">Authority Score</th>
                      <th className="px-3 py-2">Tier</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Live Status Sync</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {as6Prospects.length > 0 ? (
                      as6Prospects.map((row) => (
                        <tr key={row.domain}>
                          <td className="px-3 py-2 font-medium text-text">{row.domain}</td>
                          <td className="px-3 py-2 text-text">AS {row.authorityScore}</td>
                          <td className="px-3 py-2 text-text-muted">{row.tier}</td>
                          <td className="px-3 py-2 text-text-muted">{row.category}</td>
                          <td className="px-3 py-2">
                            <select
                              aria-label={`Status for ${row.domain}`}
                              value={row.status}
                              onChange={(e) =>
                                updateBacklinkStatus(
                                  row.domain,
                                  e.target.value as BacklinkExecutionStatus
                                )
                              }
                              className="min-h-9 rounded-sm border border-border bg-surface px-2 text-caption font-medium text-text"
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-caption text-text-muted">
                          N/A — Awaiting Export. Upload SEMrush Referring Domains CSV in /ingest.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : firstSheet ? (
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
                  {firstSheet.rows.map((row, rIdx) => (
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
          ) : (
            deliverable.docSpec && (
              <div className="space-y-3 rounded-sm border border-border bg-surface-2 p-4">
                <div className="text-title font-semibold text-text">{deliverable.docSpec.title}</div>
                <div className="text-caption text-text-muted">{deliverable.docSpec.subtitle}</div>
                {deliverable.docSpec.sections.map((sec) => (
                  <div key={sec.heading} className="space-y-1.5 border-t border-border pt-3">
                    <div className="text-heading font-semibold text-text">{sec.heading}</div>
                    {(sec.paragraphs ?? []).map((p, idx) => (
                      <p key={idx} className="whitespace-pre-wrap text-body text-text">
                        {p}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )
          )}
        </CardContent>
      </Card>

      <QaGatePanel qa={deliverable.qa} />
    </div>
  );
}
