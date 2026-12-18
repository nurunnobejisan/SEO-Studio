"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Copy, Download } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import { prepareTechnicalDeckReport } from "@/core/hospitality/reports-engine";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  generateHospitalityJsonLdBundle,
  prepareDuplicateContentDeliverable,
  prepareSitemapNavigationDeliverable,
} from "@/core/hospitality/technical-offpage-engine";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/index";

type TechTabId =
  | "technical-audit"
  | "sitemap"
  | "duplicate-content"
  | "schema-markup"
  | "site-tech-reaudit";

const TECH_TABS: Array<{ id: TechTabId; label: string; tag: string }> = [
  { id: "technical-audit", label: "#12 Technical Audit Deck", tag: "PPTX" },
  { id: "sitemap", label: "#13 Sitemap & Status Codes", tag: "XLSX" },
  { id: "duplicate-content", label: "#14 Duplicate Content (>=80%)", tag: "XLSX" },
  { id: "schema-markup", label: "#15 SchemaCraft JSON-LD & Deck", tag: "PPTX" },
  { id: "site-tech-reaudit", label: "#16 Site Tech Re-Audit", tag: "PPTX" },
];

export function TechnicalWorkbenchClient() {
  const searchParams = useSearchParams();
  const { activeProperty, datasets, recordDeliverableExport } = useHospitalityStore();

  const initialTab = (searchParams?.get("tab") as TechTabId | null) ?? "technical-audit";
  const [activeTab, setActiveTab] = React.useState<TechTabId>(
    TECH_TABS.some((t) => t.id === initialTab) ? initialTab : "technical-audit"
  );
  const [exporting, setExporting] = React.useState(false);
  const [copiedSchema, setCopiedSchema] = React.useState(false);

  const jsonLdPreview = React.useMemo(
    () => generateHospitalityJsonLdBundle(activeProperty),
    [activeProperty]
  );

  const activeData = React.useMemo(() => {
    if (activeTab === "sitemap") {
      return { kind: "sheet" as const, item: prepareSitemapNavigationDeliverable(activeProperty, datasets) };
    }
    if (activeTab === "duplicate-content") {
      return { kind: "sheet" as const, item: prepareDuplicateContentDeliverable(activeProperty, datasets) };
    }
    return {
      kind: "deck" as const,
      item: prepareTechnicalDeckReport(activeTab, activeProperty, datasets),
    };
  }, [activeTab, activeProperty, datasets]);

  const handleExport = async () => {
    if (activeData.item.qa.blocked) return;
    setExporting(true);
    try {
      const bytes = await activeData.item.buildBinary();
      const mime =
        activeData.kind === "deck"
          ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      triggerBinaryDownload(activeData.item.filename, bytes, mime);
      recordDeliverableExport(
        activeData.item.deliverableNumber,
        activeData.item.deliverableId,
        activeData.item.filename,
        activeData.item.qa.status
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Technical SEO Workbench (/technical — Tasks #12–#16)"
        description="Technical Audit PPTX builder, XML Sitemap & HTTP status validator, Jaccard >=80% duplicate content similarity auditor, SchemaCraft JSON-LD generator, and Site Tech Re-Audit comparator."
        primaryAction={
          <Button
            variant="primary"
            size="sm"
            loading={exporting}
            disabled={activeData.item.qa.blocked}
            icon={<Download className="h-4 w-4" />}
            onClick={() => void handleExport()}
          >
            Export {activeData.item.format.toUpperCase()} ({activeData.item.filename})
          </Button>
        }
      />

      <PropertyRoutingBar />

      <Card className="shadow-specular">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Technical SEO Tasks">
            {TECH_TABS.map((t) => (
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
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-heading">{activeData.item.filename}</CardTitle>
              <CardDescription>
                Verified technical diagnostics with zero fabricated metrics.
              </CardDescription>
            </div>
            <Badge variant="brand">Task #{activeData.item.deliverableNumber}</Badge>
          </div>

          {activeData.kind === "sheet" && activeData.item.sheets?.[0] && (
            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full text-left text-table">
                <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                  <tr>
                    {activeData.item.sheets[0].headers.map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeData.item.sheets[0].rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((c, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-text">
                          {c === null ? "—" : String(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeData.kind === "deck" && activeData.item.deckSpec && (
            <div className="grid gap-3 md:grid-cols-2">
              {activeData.item.deckSpec.slides.map((sl) => (
                <div
                  key={sl.slideNumber}
                  className="rounded-sm border border-border bg-surface-2 p-4"
                >
                  <div className="text-overline uppercase text-brand">
                    Slide {sl.slideNumber} · {sl.eyebrow}
                  </div>
                  <div className="mt-1 text-heading font-semibold text-text">{sl.title}</div>
                  {sl.kpis && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {sl.kpis.map((k) => (
                        <div key={k.label} className="rounded-sm border border-border bg-surface p-2">
                          <div className="text-micro text-text-muted">{k.label}</div>
                          <div className="text-body font-bold text-text">{k.value}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {sl.tableHeaders && sl.tableRows && (
                    <div className="mt-2 overflow-x-auto rounded-sm border border-border bg-surface">
                      <table className="w-full text-left text-caption">
                        <thead className="border-b border-border bg-surface-2">
                          <tr>
                            {sl.tableHeaders.map((h) => (
                              <th key={h} className="px-2 py-1 text-text">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {sl.tableRows.slice(0, 5).map((r, rIdx) => (
                            <tr key={rIdx}>
                              {r.map((c, cIdx) => (
                                <td key={cIdx} className="px-2 py-1 text-text">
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

          {activeTab === "schema-markup" && (
            <div className="space-y-2 rounded-sm border border-border bg-surface-2 p-3">
              <div className="flex items-center justify-between">
                <span className="text-caption font-semibold text-text">
                  Generated @graph JSON-LD (Hotel, LodgingBusiness, Restaurant, FAQPage, BreadcrumbList)
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={() => {
                    void navigator.clipboard?.writeText(jsonLdPreview);
                    setCopiedSchema(true);
                    setTimeout(() => setCopiedSchema(false), 1600);
                  }}
                >
                  {copiedSchema ? "Copied JSON-LD" : "Copy JSON-LD"}
                </Button>
              </div>
              <pre className="max-h-60 overflow-auto rounded-sm border border-border bg-surface p-3 font-mono text-caption text-text">
                {jsonLdPreview}
              </pre>
            </div>
          )}
        </CardContent>
      </Card>

      <QaGatePanel qa={activeData.item.qa} />
    </div>
  );
}
