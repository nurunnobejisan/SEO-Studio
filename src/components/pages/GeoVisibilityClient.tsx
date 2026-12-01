"use client";

import * as React from "react";
import { Download, FileUp, Trash2 } from "lucide-react";
import Papa from "papaparse";
import { z } from "zod";
import { EmptyState, InlineAlert, PageHeader, ProvenanceBadge } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
} from "@/components/ui/index";
import type { GeoVisibilityScore } from "@/core/visibility/score";
import { downloadTextWithCountdown } from "@/lib/download-manager";

const citationRowSchema = z.object({
  engine: z.string().trim().min(1, "Engine is required"),
  query: z.string().trim().optional().default(""),
  cited_url: z.string().trim().optional().default(""),
  cited: z
    .string()
    .trim()
    .optional()
    .default("")
    .transform((v) => {
      const n = v.toLowerCase();
      if (n === "yes" || n === "true" || n === "1") return true;
      if (n === "no" || n === "false" || n === "0") return false;
      return null;
    }),
  citation_share: z
    .string()
    .trim()
    .optional()
    .default("")
    .transform((v) => {
      if (!v) return null;
      const n = Number(v.replace(/%$/, ""));
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
    }),
});

type CitationRow = {
  engine: string;
  query: string;
  citedUrl: string;
  cited: boolean | null;
  citationShare: number | null;
};

type CitationImport = {
  importedAt: string;
  fileName: string;
  rows: CitationRow[];
};

function storageKey(propertyKey: string) {
  return `seo_studio_geo_citations_v1:${propertyKey}`;
}

function propertyStorageKey(name: string, url: string) {
  const base = (url || name || "default").trim().toLowerCase();
  return base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
}

function parseCitationCsv(text: string): { rows: CitationRow[]; errors: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  });
  const errors = parsed.errors.slice(0, 3).map((e) => `Row ${e.row ?? "?"}: ${e.message}`);
  const rows: CitationRow[] = [];
  parsed.data.forEach((raw, idx) => {
    const candidate = {
      engine: raw.engine ?? raw.ai_engine ?? raw.platform ?? "",
      query: raw.query ?? raw.prompt ?? raw.search_query ?? "",
      cited_url: raw.cited_url ?? raw.url ?? raw.source_url ?? "",
      cited: raw.cited ?? raw.is_cited ?? raw.mentioned ?? "",
      citation_share: raw.citation_share ?? raw.share ?? raw.visibility ?? "",
    };
    const res = citationRowSchema.safeParse(candidate);
    if (!res.success) {
      if (Object.values(candidate).some((v) => String(v).trim())) {
        errors.push(`Row ${idx + 2}: ${res.error.issues[0]?.message ?? "Invalid row"}`);
      }
      return;
    }
    rows.push({
      engine: res.data.engine,
      query: res.data.query,
      citedUrl: res.data.cited_url,
      cited: res.data.cited,
      citationShare: res.data.citation_share,
    });
  });
  if (rows.length === 0) {
    errors.push("No valid citation rows found. Expected columns: engine, query, cited_url, cited, citation_share.");
  }
  return { rows, errors };
}

export function GeoVisibilityClient() {
  const { activeProperty } = useWorkspace();
  const [imported, setImported] = React.useState<CitationImport | null>(null);
  const [status, setStatus] = React.useState<{ variant: "success" | "error" | "notice"; title: string; description: string } | null>(null);
  const [pasteCsv, setPasteCsv] = React.useState("");
  const [geoScore, setGeoScore] = React.useState<GeoVisibilityScore | null>(null);
  const propertyUrl = activeProperty.url?.trim() ?? "";

  React.useEffect(() => {
    if (!propertyUrl) {
      setGeoScore(null);
      return;
    }
    const controller = new AbortController();
    void fetch(`/api/visibility?targetUrl=${encodeURIComponent(propertyUrl)}`, { signal: controller.signal })
      .then(async (res) => (res.ok ? ((await res.json()) as { geoScore?: GeoVisibilityScore | null }) : null))
      .then((data) => {
        if (!controller.signal.aborted) setGeoScore(data?.geoScore ?? null);
      })
      .catch(() => {
        // Optional internal score; CSV import remains usable if unavailable.
      });
    return () => controller.abort();
  }, [propertyUrl]);

  const propertyKey = React.useMemo(
    () => propertyStorageKey(activeProperty.name, activeProperty.url),
    [activeProperty.name, activeProperty.url]
  );

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(propertyKey));
      setImported(raw ? (JSON.parse(raw) as CitationImport) : null);
    } catch {
      setImported(null);
    }
  }, [propertyKey]);

  const propertyLabel = activeProperty.name?.trim() || activeProperty.url?.trim() || "[property name]";
  const locationLabel =
    [activeProperty.city?.trim(), activeProperty.state?.trim()].filter(Boolean).join(", ") || "[location]";

  const promptTemplate = React.useMemo(
    () =>
      JSON.stringify(
        {
          property: {
            name: activeProperty.name || "",
            url: activeProperty.url || "",
            city: activeProperty.city || "",
            state: activeProperty.state || "",
          },
          prompts: [
            { category: "Brand discovery", prompt: `What is ${propertyLabel} known for?` },
            { category: "Service validation", prompt: `What services or offerings does ${propertyLabel} provide?` },
            { category: "Local intent", prompt: `Why should someone choose ${propertyLabel} near ${locationLabel}?` },
            { category: "Trust & facts", prompt: `What are the key facts and differentiators for ${propertyLabel}?` },
          ],
          citationImportFormat: {
            columns: ["engine", "query", "cited_url", "cited", "citation_share"],
            notes: "Import observed citation data only. Do not estimate citation share.",
          },
        },
        null,
        2
      ),
    [activeProperty.city, activeProperty.name, activeProperty.state, activeProperty.url, locationLabel, propertyLabel]
  );

  function saveImport(payload: CitationImport) {
    window.localStorage.setItem(storageKey(propertyKey), JSON.stringify(payload));
    setImported(payload);
  }

  function importCsvText(text: string, fileName: string) {
    const { rows, errors } = parseCitationCsv(text);
    if (errors.length > 0 || rows.length === 0) {
      setStatus({ variant: "error", title: "Invalid citation CSV", description: errors[0] ?? "No valid rows found." });
      return;
    }
    const payload: CitationImport = { importedAt: new Date().toISOString(), fileName, rows };
    saveImport(payload);
    setStatus({
      variant: "success",
      title: "Citation data imported",
      description: `Imported ${rows.length} row(s) for ${propertyLabel}. Data is labeled imported and stored locally for this property.`,
    });
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setPasteCsv(text);
    importCsvText(text, file.name);
    e.target.value = "";
  }

  function clearImport() {
    window.localStorage.removeItem(storageKey(propertyKey));
    setImported(null);
    setStatus({ variant: "notice", title: "Imported citation data cleared", description: "Citation share is unavailable until you import data." });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Imported GEO Citations"
        description="Import observed AI citation data for the active property. SEO Studio does not estimate or fabricate citation share."
              />

      {status && <InlineAlert variant={status.variant} title={status.title} description={status.description} />}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>GEO visibility score</CardTitle>
            <CardDescription>Internal score with explicit provenance; separate from imported citation logs below.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {geoScore ? (
            <>
              <p className="text-sm font-semibold text-text">
                {geoScore.score === null ? "Unavailable" : `${geoScore.score}/100`}{" "}
                <span className="text-caption text-text-muted">({geoScore.provenance})</span>
              </p>
              <p className="text-caption text-text-muted">{geoScore.reason}</p>
              <p className="text-caption text-text-muted">
                On-page citability: {geoScore.components.onPageCitability.provenance} · Provider mentions:{" "}
                {geoScore.components.providerMentions.provenance} · Google AI Overviews: unavailable
              </p>
            </>
          ) : (
            <p className="text-caption text-text-muted">
              No internal visibility run for this URL yet. Existing import and export controls are unchanged.
            </p>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue="import">
        <TabsList>
          <TabsTrigger value="import">Import Citation CSV</TabsTrigger>
          <TabsTrigger value="prompts">Prompt Template</TabsTrigger>
        </TabsList>

        <TabsContent value="import" className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Import observed citation data</CardTitle>
                <CardDescription>
                  CSV columns: engine, query, cited_url, cited, citation_share. Stored per property in local browser storage.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ProvenanceBadge status={imported ? "imported" : "unavailable"} />
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border border-border bg-surface px-3.5 text-caption font-medium text-text hover:bg-surface-2">
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  <span>Choose CSV file</span>
                  <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void handleFileUpload(e)} />
                </label>
                {imported && (
                  <Button variant="secondary" size="sm" onClick={clearImport} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}>
                    Clear import
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                label="CSV content"
                rows={10}
                value={pasteCsv}
                onChange={(e) => setPasteCsv(e.target.value)}
                placeholder={"engine,query,cited_url,cited,citation_share\nexample-engine,What is this property known for?,https://example.com,yes,25"}
                className="font-mono text-caption"
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => importCsvText(pasteCsv, "pasted-citations.csv")} disabled={!pasteCsv.trim()}>
                  Import CSV
                </Button>
              </div>
              {!imported ? (
                <EmptyState
                  icon={<FileUp className="h-5 w-5" aria-hidden="true" />}
                  title="No citation data imported"
                  description="Citation share is unavailable until you import observed citation data for this property."
                />
              ) : (
                <InlineAlert
                  variant="notice"
                  title="Imported citation data active"
                  description={`Imported ${imported.rows.length} row(s) from ${imported.fileName} on ${new Date(imported.importedAt).toLocaleString()}.`}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prompts">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Prompt template</CardTitle>
                <CardDescription>Use this neutral template to collect observed AI responses outside SEO Studio, then import results as CSV.</CardDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Download className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  downloadTextWithCountdown(
                    `${propertyLabel.replace(/[^a-zA-Z0-9]+/g, "_")}_geo_prompt_template.json`,
                    promptTemplate,
                    "application/json",
                    3
                  );
                  toast.success("Prompt template download started");
                }}
              >
                Download template
              </Button>
            </CardHeader>
            <CardContent>
              <Textarea label="Template JSON" rows={14} value={promptTemplate} readOnly className="font-mono text-caption" />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
