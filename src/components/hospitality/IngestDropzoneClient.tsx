"use client";

import * as React from "react";
import { Database, FileUp, FlaskConical, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  AWAITING_EXPORT_LABEL,
  type InterpageTemplateFormat,
} from "@/core/hospitality/types";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Switch,
} from "@/components/ui/index";

export function IngestDropzoneClient() {
  const {
    activeProperty,
    datasets,
    updateActiveProperty,
    ingestFiles,
    loadQaSampleFixture,
    clearDatasets,
  } = useHospitalityStore();

  const [uploading, setUploading] = React.useState(false);
  const [forceReAudit, setForceReAudit] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      await ingestFiles(Array.from(fileList), { forceReAuditCrawl: forceReAudit });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to parse uploaded file.");
    } finally {
      setUploading(false);
    }
  };

  const datasetCards = [
    {
      label: "SEMrush Organic Keywords",
      value:
        datasets.keywords.length > 0
          ? `${datasets.keywords.length} deduplicated keywords`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.keywords.length > 0,
    },
    {
      label: "Comp Set Position Tracking",
      value:
        datasets.compsetKeywords.length > 0
          ? `${datasets.compsetKeywords.length} tracked keywords`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.compsetKeywords.length > 0,
    },
    {
      label: "AI Visibility Suite Prompts",
      value:
        datasets.aiPrompts.length > 0
          ? `${datasets.aiPrompts.length} LLM prompt checks`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.aiPrompts.length > 0,
    },
    {
      label: "Site Audit PDF Summary",
      value:
        datasets.siteAudit?.healthScore !== null && datasets.siteAudit?.healthScore !== undefined
          ? `Health ${datasets.siteAudit.healthScore}% · ${datasets.siteAudit.errors ?? 0} errors`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.siteAudit !== null,
    },
    {
      label: "Initial Crawl & Re-Audit Crawl",
      value:
        datasets.crawlPages.length > 0 || datasets.reAuditPages.length > 0
          ? `${datasets.crawlPages.length} initial · ${datasets.reAuditPages.length} re-audit URLs`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.crawlPages.length > 0,
    },
    {
      label: "Referring Domains & Citations",
      value:
        datasets.backlinks.length > 0 || datasets.citations.length > 0
          ? `${datasets.backlinks.length} domains · ${datasets.citations.length} citations`
          : AWAITING_EXPORT_LABEL,
      ready: datasets.backlinks.length > 0 || datasets.citations.length > 0,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Universal Data Dropzone (/ingest)"
        description="Drop SEMrush CSV/XLSX exports, Semrush Site Audit PDFs, AI Visibility Suite CSVs, Screaming Frog crawls, GA4/GSC, and Citation exports. 100% browser-local parsing with automatic deduplication."
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<FlaskConical className="h-4 w-4" />}
              onClick={loadQaSampleFixture}
            >
              Load Labeled QA Sample Fixture
            </Button>
            <Button
              variant="destructive"
              size="sm"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={clearDatasets}
            >
              Clear Data
            </Button>
          </div>
        }
      />

      <PropertyRoutingBar />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-specular">
          <CardHeader>
            <CardTitle>Bulk File Dropzone</CardTitle>
            <CardDescription>
              Auto-detects SEMrush Positions, Comp Set matrices, AI Visibility Suite, Site Audit PDFs, Screaming Frog CSVs, Referring Domains, and NAP Citations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFiles(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed p-8 text-center transition-colors ${
                dragActive ? "border-brand bg-brand-soft" : "border-border bg-surface-2"
              }`}
            >
              <FileUp className="h-8 w-8 text-text-muted" aria-hidden="true" />
              <p className="mt-2 text-body font-medium text-text">
                Drag and drop CSV, XLSX, or Site Audit PDF files here
              </p>
              <p className="mt-1 text-caption text-text-muted">
                Zero external API calls — parsed and deduplicated locally in IndexedDB.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".csv,.tsv,.xlsx,.xls,.pdf"
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />
              <Button
                variant="primary"
                size="sm"
                className="mt-4"
                loading={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                Select Export Files
              </Button>
            </div>

            <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2">
              <div>
                <div className="text-caption font-medium text-text">
                  Tag next crawl CSV as Post-Fix Re-Audit (Task #16)
                </div>
                <div className="text-caption text-text-muted">
                  Files with &quot;reaudit&quot; in the filename are also routed automatically.
                </div>
              </div>
              <Switch
                checked={forceReAudit}
                onCheckedChange={setForceReAudit}
                aria-label="Tag crawl CSV as Post-Fix Re-Audit"
              />
            </div>

            {errorMsg && (
              <div className="rounded-sm border border-error/30 bg-error-soft p-3 text-caption text-error-fg">
                {errorMsg}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-specular">
          <CardHeader>
            <CardTitle>Property Profile &amp; Optional Deliverable Toggles</CardTitle>
            <CardDescription>
              Shared configuration across all 26 agency deliverables and report templates.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-caption font-medium text-text-muted">Property Name</label>
                <Input
                  value={activeProperty.name}
                  onChange={(e) => updateActiveProperty({ name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-caption font-medium text-text-muted">
                  Hotel Namecode (Task #9)
                </label>
                <Input
                  value={activeProperty.nameCode}
                  onChange={(e) =>
                    updateActiveProperty({ nameCode: e.target.value.toUpperCase() })
                  }
                />
              </div>
              <div>
                <label className="text-caption font-medium text-text-muted">Primary Domain</label>
                <Input
                  value={activeProperty.domain}
                  onChange={(e) => updateActiveProperty({ domain: e.target.value })}
                />
              </div>
              <div>
                <label className="text-caption font-medium text-text-muted">
                  Brand Regex Filter
                </label>
                <Input
                  value={activeProperty.brandRegexPattern}
                  onChange={(e) => updateActiveProperty({ brandRegexPattern: e.target.value })}
                />
              </div>
              <div>
                <label className="text-caption font-medium text-text-muted">Canonical Address</label>
                <Input
                  value={activeProperty.nap.address}
                  onChange={(e) =>
                    updateActiveProperty({
                      nap: { ...activeProperty.nap, address: e.target.value },
                    })
                  }
                />
              </div>
              <div>
                <label className="text-caption font-medium text-text-muted">Canonical Phone</label>
                <Input
                  value={activeProperty.nap.phone}
                  onChange={(e) =>
                    updateActiveProperty({
                      nap: { ...activeProperty.nap, phone: e.target.value },
                    })
                  }
                />
              </div>
            </div>

            <div>
              <label className="text-caption font-medium text-text-muted">
                Comp Set Domains (comma-separated, 3–5 competitors)
              </label>
              <Input
                value={activeProperty.compSetDomains.join(", ")}
                onChange={(e) =>
                  updateActiveProperty({
                    compSetDomains: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>

            <div className="grid gap-2 pt-1 sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2">
                <span className="text-caption font-medium text-text">Task #9 Menu Audit</span>
                <Switch
                  checked={activeProperty.optionalMenuAuditEnabled}
                  onCheckedChange={(v) =>
                    updateActiveProperty({ optionalMenuAuditEnabled: v })
                  }
                  aria-label="Toggle optional Task #9 Menu Audit"
                />
              </div>
              <div className="flex items-center justify-between rounded-sm border border-border bg-surface-2 px-3 py-2">
                <span className="text-caption font-medium text-text">Task #19 GBP Posts</span>
                <Switch
                  checked={activeProperty.optionalGbpEnabled}
                  onCheckedChange={(v) => updateActiveProperty({ optionalGbpEnabled: v })}
                  aria-label="Toggle optional Task #19 GBP Postings"
                />
              </div>
              <div>
                <select
                  aria-label="Task #10 Interpage Linking Template"
                  value={activeProperty.interpageTemplateFormat}
                  onChange={(e) =>
                    updateActiveProperty({
                      interpageTemplateFormat: e.target.value as InterpageTemplateFormat,
                    })
                  }
                  className="min-h-11 w-full rounded-sm border border-border bg-surface px-2.5 text-caption font-medium text-text"
                >
                  <option value="marriott">#10: Marriott Brand Format</option>
                  <option value="soft_vanity">#10: Soft / Vanity Format</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-specular">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-text-muted" aria-hidden="true" />
            <CardTitle>Active Audit Context Bus — Ingested Dataset Telemetry</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {datasetCards.map((card) => (
              <div
                key={card.label}
                className="flex items-center justify-between rounded-sm border border-border bg-surface-2 p-3"
              >
                <div>
                  <div className="text-caption text-text-muted">{card.label}</div>
                  <div className="mt-0.5 text-body font-semibold text-text">{card.value}</div>
                </div>
                <Badge variant={card.ready ? "success" : "neutral"} dot>
                  {card.ready ? "Ingested" : "Awaiting"}
                </Badge>
              </div>
            ))}
          </div>

          {datasets.ingestLogs.length > 0 && (
            <div className="overflow-x-auto rounded-sm border border-border">
              <table className="w-full text-left text-table">
                <thead className="border-b border-border bg-surface-2 text-caption text-text-muted">
                  <tr>
                    <th className="px-3 py-2">Filename</th>
                    <th className="px-3 py-2">Detected Schema</th>
                    <th className="px-3 py-2">Rows Accepted</th>
                    <th className="px-3 py-2">Duplicates Merged</th>
                    <th className="px-3 py-2">Ingested At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {datasets.ingestLogs.slice(0, 12).map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 font-medium text-text">{log.filename}</td>
                      <td className="px-3 py-2">
                        <Badge variant="brand">{log.detectedType}</Badge>
                      </td>
                      <td className="px-3 py-2 text-text">{log.rowsAccepted}</td>
                      <td className="px-3 py-2 text-text-muted">{log.duplicatesRemoved}</td>
                      <td className="px-3 py-2 text-text-muted">
                        {new Date(log.ingestedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
