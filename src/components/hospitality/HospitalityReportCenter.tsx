"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Archive, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Presentation } from "lucide-react";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import {
  buildClientDeliverablePackZip,
  resolveDeliverablePackZipFilename,
} from "@/core/hospitality/report-pack";
import {
  prepareBaselineSeoAiReport,
  prepareCompSetRankingXlsx,
  prepareFinal18SlideReport,
  prepareMonthlySeoVisibilityReport,
  prepareQuarterlySeoAiReport,
  prepareTechnicalDeckReport,
  type GeneratedReportPreview,
} from "@/core/hospitality/reports-engine";
import { runPreExportQA } from "@/core/hospitality/qa-gate";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/index";

type ReportTabId =
  | "monthly"
  | "baseline"
  | "quarterly"
  | "final-18"
  | "compset-ranking"
  | "technical-decks"
  | "deliverable-pack";

const REPORT_TABS: Array<{ id: ReportTabId; label: string; taskTag: string }> = [
  { id: "monthly", label: "Monthly SEO Visibility", taskTag: "#24 PPTX" },
  { id: "baseline", label: "SEO & AI Baseline (Milan)", taskTag: "#2 PPTX" },
  { id: "quarterly", label: "Quarterly SEO & AI", taskTag: "#25 PPTX" },
  { id: "final-18", label: "Final 18-Slide Master", taskTag: "#26 PPTX" },
  { id: "compset-ranking", label: "Comp Set Ranking Diff", taskTag: "#5 XLSX" },
  { id: "technical-decks", label: "Tech / Schema / Re-Audit", taskTag: "#12 #15 #16" },
  { id: "deliverable-pack", label: "Full Client Pack", taskTag: "1-Click ZIP" },
];

export function HospitalityReportCenter() {
  const searchParams = useSearchParams();
  const { activeProperty, datasets, recordDeliverableExport } = useHospitalityStore();

  const initialTab = (searchParams?.get("tab") as ReportTabId | null) ?? "monthly";
  const [activeTab, setActiveTab] = React.useState<ReportTabId>(
    REPORT_TABS.some((t) => t.id === initialTab) ? initialTab : "monthly"
  );
  const [techVariant, setTechVariant] = React.useState<
    "technical-audit" | "schema-markup" | "site-tech-reaudit"
  >("technical-audit");
  const [slideIdx, setSlideIdx] = React.useState(0);
  const [sheetIdx, setSheetIdx] = React.useState(0);
  const [exporting, setExporting] = React.useState(false);

  React.useEffect(() => {
    setSlideIdx(0);
    setSheetIdx(0);
  }, [activeTab, techVariant, activeProperty.id, activeProperty.baselineCohort, activeProperty.propertyType]);

  const activeReport: GeneratedReportPreview | null = React.useMemo(() => {
    if (activeTab === "monthly") return prepareMonthlySeoVisibilityReport(activeProperty, datasets);
    if (activeTab === "baseline") return prepareBaselineSeoAiReport(activeProperty, datasets);
    if (activeTab === "quarterly") return prepareQuarterlySeoAiReport(activeProperty, datasets);
    if (activeTab === "final-18") return prepareFinal18SlideReport(activeProperty, datasets);
    if (activeTab === "compset-ranking") return prepareCompSetRankingXlsx(activeProperty, datasets);
    if (activeTab === "technical-decks") {
      return prepareTechnicalDeckReport(techVariant, activeProperty, datasets);
    }
    return null;
  }, [activeTab, techVariant, activeProperty, datasets]);

  const zipPackFilename = React.useMemo(
    () => resolveDeliverablePackZipFilename(activeProperty),
    [activeProperty]
  );

  const zipPackQa = React.useMemo(
    () =>
      runPreExportQA("full-deliverable-pack-zip", {
        filename: zipPackFilename,
        property: activeProperty,
        hasAwaitingDataPlaceholders:
          datasets.keywords.length === 0 ||
          datasets.aiPrompts.length === 0 ||
          datasets.siteAudit === null,
      }),
    [zipPackFilename, activeProperty, datasets]
  );

  const handleExportSingle = async () => {
    if (!activeReport || activeReport.qa.blocked) return;
    setExporting(true);
    try {
      const bytes = await activeReport.buildBinary();
      const mime =
        activeReport.format === "pptx"
          ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      triggerBinaryDownload(activeReport.filename, bytes, mime);
      recordDeliverableExport(
        activeReport.deliverableNumber,
        activeReport.deliverableId,
        activeReport.filename,
        activeReport.qa.status
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportZipPack = async () => {
    if (zipPackQa.blocked) return;
    setExporting(true);
    try {
      const pack = await buildClientDeliverablePackZip(activeProperty, datasets);
      triggerBinaryDownload(pack.zipFilename, pack.zipBytes, "application/zip");
      for (const num of [2, 5, 12, 15, 16, 24, 25, 26]) {
        recordDeliverableExport(num, `pack-${num}`, pack.zipFilename, pack.qa.status);
      }
    } finally {
      setExporting(false);
    }
  };

  const slides = activeReport?.deckSpec?.slides ?? [];
  const currentSlide = slides[Math.min(slideIdx, Math.max(slides.length - 1, 0))];
  const sheets = activeReport?.sheetSpecs ?? [];
  const currentSheet = sheets[Math.min(sheetIdx, Math.max(sheets.length - 1, 0))];

  return (
    <section aria-label="Flagship Hospitality Report Center" className="space-y-6">
      <PropertyRoutingBar />

      <Card className="shadow-specular">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="brand">Flagship Report Center</Badge>
                <Badge variant="outline">Vol &gt;= 40 Non-Branded Filter Active</Badge>
              </div>
              <CardTitle className="mt-1.5 text-title">
                Hospitality SEO &amp; AI Visibility Report Generators
              </CardTitle>
              <CardDescription>
                Interactive slide &amp; worksheet previews, Pre-Export QA gates, and 1-click .pptx, .xlsx, and .zip deliverables.
              </CardDescription>
            </div>

            {activeTab === "deliverable-pack" ? (
              <Button
                variant="primary"
                loading={exporting}
                disabled={zipPackQa.blocked}
                icon={<Archive className="h-4 w-4" />}
                onClick={() => void handleExportZipPack()}
              >
                Download Full Client Pack (.zip)
              </Button>
            ) : (
              activeReport && (
                <Button
                  variant="primary"
                  loading={exporting}
                  disabled={activeReport.qa.blocked}
                  icon={<Download className="h-4 w-4" />}
                  onClick={() => void handleExportSingle()}
                >
                  Download {activeReport.format.toUpperCase()} ({activeReport.filename})
                </Button>
              )
            )}
          </div>

          <div
            role="tablist"
            aria-label="7 Flagship Report Generators"
            className="flex flex-wrap gap-1.5 pt-1"
          >
            {REPORT_TABS.map((t) => {
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-sm px-3 py-1.5 text-caption font-medium transition-colors ${
                    selected
                      ? "bg-brand text-brand-fg"
                      : "border border-border bg-surface-2 text-text-muted hover:text-text"
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="rounded-sm bg-surface/30 px-1.5 py-0.5 text-micro">
                    {t.taskTag}
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === "technical-decks" && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <span className="text-caption font-medium text-text-muted">Select Technical Deck:</span>
              {(
                [
                  { id: "technical-audit", label: "Task #12: Technical Audit (.pptx)" },
                  { id: "schema-markup", label: "Task #15: Schema Markup (.pptx)" },
                  { id: "site-tech-reaudit", label: "Task #16: Site Tech Re-Audit (.pptx)" },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.id}
                  size="sm"
                  variant={techVariant === opt.id ? "primary" : "secondary"}
                  onClick={() => setTechVariant(opt.id)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {activeTab === "deliverable-pack" ? (
            <div className="space-y-4 rounded-sm border border-border bg-surface-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-heading font-semibold text-text">{zipPackFilename}</div>
                  <p className="text-caption text-text-muted">
                    Bundles all 8 flagship report decks &amp; workbooks (#2, #5, #12, #15, #16, #24, #25, #26) plus QA-Verification-Manifest.json.
                  </p>
                </div>
                <Badge variant="success">8 Deliverables + QA Manifest</Badge>
              </div>
              <ul className="grid gap-2 text-caption text-text sm:grid-cols-2">
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #24 Monthly SEO Visibility Analysis - {activeProperty.name}.pptx
                </li>
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #2 SEO &amp; AI Visibility Baseline - {activeProperty.name}.pptx
                </li>
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #25 Quarterly SEO &amp; AI Visibility Analysis - {activeProperty.name}.pptx
                </li>
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #26 Final SEO &amp; AI Visibility Analysis - {activeProperty.name}.pptx (18 Slides)
                </li>
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #5 Keyword Ranking Report update for comp set - {activeProperty.name}.xlsx
                </li>
                <li className="rounded-sm border border-border bg-surface p-2.5">
                  #12 / #15 / #16 Technical Audit, Schema &amp; Tech Re-Audit .pptx Decks
                </li>
              </ul>
            </div>
          ) : activeReport?.format === "pptx" && currentSlide ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-caption text-text-muted">
                  <Presentation className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Live 16:9 Slide Preview — Slide {currentSlide.slideNumber} of {slides.length}
                  </span>
                  <Badge variant="neutral">{activeReport.deckSpec?.cohortBadge}</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={slideIdx <= 0}
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    icon={<ChevronLeft className="h-4 w-4" />}
                  >
                    Prev Slide
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={slideIdx >= slides.length - 1}
                    onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    icon={<ChevronRight className="h-4 w-4" />}
                  >
                    Next Slide
                  </Button>
                </div>
              </div>

              <div className="rounded-md border border-border-strong bg-surface p-5 shadow-specular">
                <div className="text-overline uppercase text-brand">{currentSlide.eyebrow}</div>
                <h3 className="mt-1 text-title font-semibold text-text">{currentSlide.title}</h3>
                {currentSlide.subtitle && (
                  <p className="mt-0.5 text-caption text-text-muted">{currentSlide.subtitle}</p>
                )}

                {currentSlide.kpis && currentSlide.kpis.length > 0 && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {currentSlide.kpis.map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-sm border border-border bg-surface-2 p-3"
                      >
                        <div className="text-caption text-text-muted">{kpi.label}</div>
                        <div className="mt-1 text-heading font-bold text-text">{kpi.value}</div>
                        {kpi.delta && (
                          <div className="mt-0.5 text-micro font-medium text-success">
                            {kpi.delta}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {currentSlide.tableHeaders && currentSlide.tableRows && (
                  <div className="mt-4 overflow-x-auto rounded-sm border border-border">
                    <table className="w-full text-left text-table">
                      <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                        <tr>
                          {currentSlide.tableHeaders.map((h) => (
                            <th key={h} className="px-3 py-2">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {currentSlide.tableRows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 text-text">
                                {String(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {currentSlide.bullets && currentSlide.bullets.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-body text-text">
                    {currentSlide.bullets.map((b, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-brand">•</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            activeReport?.format === "xlsx" &&
            currentSheet && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-caption text-text-muted">
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    <span>Live Workbook Preview — {activeReport.filename}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sheets.map((sh, idx) => (
                      <Button
                        key={sh.name}
                        size="sm"
                        variant={sheetIdx === idx ? "primary" : "secondary"}
                        onClick={() => setSheetIdx(idx)}
                      >
                        {sh.name}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-sm border border-border">
                  <table className="w-full text-left text-table">
                    <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                      <tr>
                        {currentSheet.headers.map((h) => (
                          <th key={h} className="px-3 py-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {currentSheet.rows.slice(0, 15).map((row, rIdx) => (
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
              </div>
            )
          )}
        </CardContent>
      </Card>

      <QaGatePanel qa={activeTab === "deliverable-pack" ? zipPackQa : activeReport!.qa} />
    </section>
  );
}
