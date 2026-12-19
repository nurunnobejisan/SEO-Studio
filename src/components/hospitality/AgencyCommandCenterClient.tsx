"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ArrowUpRight, Clock, Download, FlaskConical } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { triggerBinaryDownload } from "@/core/hospitality/exporters";
import {
  buildClientDeliverablePackZip,
  prepareAllActive26Deliverables,
  resolveDeliverablePackZipFilename,
} from "@/core/hospitality/report-pack";
import { useHospitalityStore } from "@/core/hospitality/store";
import { COGWHEEL_TEMPLATE_REFS } from "@/core/hospitality/template-links";
import {
  AWAITING_EXPORT_LABEL,
  DELIVERABLE_CATALOG,
  resolveDeliverableFilename,
  type DeliverableSection,
} from "@/core/hospitality/types";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/index";

const SECTIONS: DeliverableSection[] = [
  "Kickoff",
  "On-Page SEO",
  "Technical SEO",
  "Off-Page SEO",
  "Local SEO",
  "Reporting",
];

export function AgencyCommandCenterClient() {
  const {
    activeProperty,
    datasets,
    exportRecords,
    recordDeliverableExport,
    loadQaSampleFixture,
  } = useHospitalityStore();

  const [zipLoading, setZipLoading] = React.useState(false);
  const [exportingNum, setExportingNum] = React.useState<number | null>(null);
  const [filterSection, setFilterSection] = React.useState<DeliverableSection | "All">("All");

  const preparedMap = React.useMemo(() => {
    const items = prepareAllActive26Deliverables(activeProperty, datasets);
    const map = new Map<number, (typeof items)[number]>();
    for (const item of items) {
      map.set(item.deliverableNumber, item);
    }
    return map;
  }, [activeProperty, datasets]);

  const exportedCount = Object.keys(exportRecords).length;
  const readyVerifiedCount = Array.from(preparedMap.values()).filter(
    (p) => p.qa.status === "green"
  ).length;
  const totalBenchmarkMinutes = DELIVERABLE_CATALOG.reduce((sum, d) => sum + d.minutesSaved, 0);
  const realizedMinutesSaved = DELIVERABLE_CATALOG.filter((d) =>
    Boolean(exportRecords[d.number])
  ).reduce((sum, d) => sum + d.minutesSaved, 0);

  const zipName = resolveDeliverablePackZipFilename(activeProperty);

  const handleBulkZip = async () => {
    setZipLoading(true);
    try {
      const pack = await buildClientDeliverablePackZip(activeProperty, datasets);
      triggerBinaryDownload(pack.zipFilename, pack.zipBytes, "application/zip");
      for (const num of pack.includedNumbers) {
        recordDeliverableExport(num, `bulk-${num}`, pack.zipFilename, pack.qa.status);
      }
    } finally {
      setZipLoading(false);
    }
  };

  const handleSingleDownload = async (num: number) => {
    const item = preparedMap.get(num);
    if (!item || item.qa.blocked) return;
    setExportingNum(num);
    try {
      const bytes = await item.buildBinary();
      triggerBinaryDownload(item.filename, bytes);
      recordDeliverableExport(num, item.deliverableId, item.filename, item.qa.status);
    } finally {
      setExportingNum(null);
    }
  };

  const visibleDeliverables = DELIVERABLE_CATALOG.filter((d) =>
    filterSection === "All" ? true : d.section === filterSection
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency Fleet Command Center (/dashboard)"
        description="Unified 26-deliverable Hospitality SEO & GEO automation hub with Zero-Cost ($0 paid API egress) and Honest Provenance enforcement."
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<FlaskConical className="h-4 w-4" />}
              onClick={loadQaSampleFixture}
            >
              Load QA Sample Fixture
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={zipLoading}
              icon={<Archive className="h-4 w-4" />}
              onClick={() => void handleBulkZip()}
            >
              Export All 26 Deliverables ({zipName})
            </Button>
          </div>
        }
      />

      <PropertyRoutingBar />

      <div className="grid gap-3 rounded-md border border-border bg-surface-2 p-4 sm:grid-cols-3" aria-label="3-Step Quick Start">
        <div className="flex items-start gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-caption font-bold text-brand-fg">1</span>
          <div>
            <div className="text-caption font-semibold text-text">Pick Property or Load Sample</div>
            <div className="text-caption text-text-muted">Choose a client above or click Load QA Sample Fixture.</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-caption font-bold text-brand-fg">2</span>
          <div>
            <div className="text-caption font-semibold text-text">Upload Exports (Optional)</div>
            <div className="text-caption text-text-muted">Drop SEMrush, Crawl, or AI CSVs in Universal Data Ingest.</div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-caption font-bold text-brand-fg">3</span>
          <div>
            <div className="text-caption font-semibold text-text">Open or Export Deliverables</div>
            <div className="text-caption text-text-muted">Open any task below or download all 26 files as one ZIP.</div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-specular">
          <CardContent className="pt-4">
            <div className="text-caption text-text-muted">26-Deliverable Readiness</div>
            <div className="mt-1 text-display font-bold text-text">
              {readyVerifiedCount} / {DELIVERABLE_CATALOG.length}
            </div>
            <div className="mt-1 text-caption text-text-muted">
              {readyVerifiedCount > 0
                ? "Populated with verified datasets"
                : AWAITING_EXPORT_LABEL}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-specular">
          <CardContent className="pt-4">
            <div className="text-caption text-text-muted">Exported This Cycle</div>
            <div className="mt-1 text-display font-bold text-text">
              {exportedCount} / {DELIVERABLE_CATALOG.length}
            </div>
            <div className="mt-1 text-caption text-text-muted">
              Pre-Export QA gated (.pptx / .xlsx / .docx)
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-specular">
          <CardContent className="pt-4">
            <div className="flex items-center gap-1.5 text-caption text-text-muted">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Est. Time Saved (Pending Pilot)</span>
            </div>
            <div className="mt-1 text-display font-bold text-text">
              {(realizedMinutesSaved / 60).toFixed(1)} hrs
            </div>
            <div className="mt-1 text-caption text-text-muted">
              {(totalBenchmarkMinutes / 60).toFixed(1)} hrs full-cycle capacity per property
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-specular">
          <CardContent className="pt-4">
            <div className="text-caption text-text-muted">Contract Guardrails</div>
            <div className="mt-1 text-title font-bold text-success">$0 Additional API Cost</div>
            <div className="mt-1 text-caption text-text-muted">
              Existing SEMrush/Visibility Suite assumed · Confirm Vercel Pro for agency use
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-specular">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>26-Deliverable Completion &amp; QA Matrix</CardTitle>
              <CardDescription>
                Open any specialized workbench or export template-matched files directly after automated QA validation.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["All", ...SECTIONS] as const).map((sec) => (
                <Button
                  key={sec}
                  size="sm"
                  variant={filterSection === sec ? "primary" : "secondary"}
                  onClick={() => setFilterSection(sec)}
                >
                  {sec}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div className="overflow-x-auto rounded-sm border border-border">
            <table className="w-full text-left text-table">
              <thead className="border-b border-border bg-surface-2 text-caption font-semibold text-text">
                <tr>
                  <th className="px-3 py-2">Deliverable</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleDeliverables.map((spec) => {
                  const isOptionalOff =
                    (spec.optionalFlag === "optionalMenuAuditEnabled" &&
                      !activeProperty.optionalMenuAuditEnabled) ||
                    (spec.optionalFlag === "optionalGbpEnabled" &&
                      !activeProperty.optionalGbpEnabled);
                  const prepared = preparedMap.get(spec.number);
                  const exported = exportRecords[spec.number];
                  const resolvedName = resolveDeliverableFilename(spec, activeProperty);
                  const tplRef = COGWHEEL_TEMPLATE_REFS.find((r) => r.number === spec.number);

                  return (
                    <tr key={spec.number}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-caption font-semibold text-text-muted">#{spec.number}</span>
                          <span className="font-semibold text-text">{spec.title}</span>
                        </div>
                        <div className="mt-0.5 text-caption text-text-muted">{resolvedName}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="neutral">{spec.section}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        {isOptionalOff ? (
                          <Badge variant="outline">Optional (Disabled)</Badge>
                        ) : exported ? (
                          <Badge variant="success" dot>
                            Exported
                          </Badge>
                        ) : prepared?.qa.status === "green" ? (
                          <Badge variant="success" dot>
                            Built — Pending Pilot
                          </Badge>
                        ) : prepared?.qa.status === "red" ? (
                          <Badge variant="error" dot>
                            QA Blocked
                          </Badge>
                        ) : (
                          <Badge variant="warning" dot>
                            {AWAITING_EXPORT_LABEL}
                          </Badge>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <Button variant="secondary" size="sm" asChild>
                            <Link href={spec.workbenchHref}>
                              Open
                              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </Button>
                          {tplRef && (
                            <Button variant="ghost" size="sm" asChild>
                              <a href={tplRef.templateUrl} target="_blank" rel="noopener noreferrer" title={`Open ${tplRef.docType} template`}>
                                Template
                              </a>
                            </Button>
                          )}
                          {!isOptionalOff && prepared && (
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={exportingNum === spec.number}
                              disabled={prepared.qa.blocked}
                              icon={<Download className="h-3.5 w-3.5" />}
                              onClick={() => void handleSingleDownload(spec.number)}
                              aria-label={`Export ${spec.title}`}
                            >
                              .{spec.format}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
