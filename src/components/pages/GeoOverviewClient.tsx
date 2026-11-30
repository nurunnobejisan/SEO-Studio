"use client";

import * as React from "react";
import { AlertTriangle, Download, FileUp, Play, Sparkles } from "lucide-react";
import Papa from "papaparse";
import { z } from "zod";
import {
  DataTable,
  EmptyState,
  InlineAlert,
  KpiTile,
  LoadingState,
  PageHeader,
  ProvenanceBadge,
  ScoreRing,
  type ProvenanceStatus,
} from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import {
  Badge,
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
} from "@/components/ui/index";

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
      const cleaned = v.replace(/%$/, "");
      const num = Number(cleaned);
      return Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : null;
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

function citationStorageKey(propertyKey: string) {
  return `seo_studio_geo_citations_v1:${propertyKey}`;
}

function propertyStorageKey(name: string, url: string) {
  const base = (url || name || "default").trim().toLowerCase();
  return base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
}

function normalizeCitationRows(rows: z.infer<typeof citationRowSchema>[]): CitationRow[] {
  return rows.map((r) => ({
    engine: r.engine,
    query: r.query ?? "",
    citedUrl: r.cited_url ?? "",
    cited: r.cited,
    citationShare: r.citation_share,
  }));
}

function parseCitationCsv(text: string): { rows: CitationRow[]; errors: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  });
  const errors: string[] = [];
  if (parsed.errors.length > 0) {
    errors.push(...parsed.errors.slice(0, 3).map((e) => `Row ${e.row ?? "?"}: ${e.message}`));
  }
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
    rows.push(...normalizeCitationRows([res.data]));
  });
  if (rows.length === 0) {
    errors.push("No valid citation rows found. Expected columns: engine, query, cited_url, cited, citation_share.");
  }
  return { rows, errors };
}

const SCHEMA_FAMILIES = [
  {
    label: "Organization / Website",
    types: ["Organization", "WebSite", "BreadcrumbList", "LocalBusiness"],
    recommendation: "Publish Organization/WebSite schema with name, url, logo, sameAs, and BreadcrumbList.",
  },
  {
    label: "Primary entity schema",
    types: ["Hotel", "LodgingBusiness", "Product", "Service", "SoftwareApplication", "Restaurant", "LocalBusiness"],
    recommendation: "Declare a primary entity schema matching the page purpose with complete identifying properties.",
  },
  {
    label: "FAQ / Direct answers",
    types: ["FAQPage", "Question", "Answer", "QAPage"],
    recommendation: "Add FAQPage/QAPage schema for real user questions with concise, factual answers.",
  },
  {
    label: "Article / How-to",
    types: ["Article", "BlogPosting", "HowTo", "TechArticle"],
    recommendation: "Use Article/HowTo schema where content is instructional or editorial.",
  },
  {
    label: "Reviews / Ratings",
    types: ["Review", "AggregateRating", "Rating"],
    recommendation: "Only include review/rating schema when source data is visible and policy-compliant.",
  },
];

function readinessStatus(value: number | null | undefined, good = 70, warn = 40): { label: string; variant: "success" | "warning" | "error" | "neutral" } {
  if (value === null || value === undefined) return { label: "Not measured", variant: "neutral" };
  if (value >= good) return { label: "Strong", variant: "success" };
  if (value >= warn) return { label: "Needs work", variant: "warning" };
  return { label: "Weak", variant: "error" };
}

export function GeoOverviewClient() {
  const { activeProperty, auditReport, auditLoading, auditError, runFullWebsiteAudit } = useWorkspace();
  const [citationImport, setCitationImport] = React.useState<CitationImport | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const propertyKey = React.useMemo(
    () => propertyStorageKey(activeProperty.name, activeProperty.url),
    [activeProperty.name, activeProperty.url]
  );

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(citationStorageKey(propertyKey));
      if (!raw) {
        setCitationImport(null);
        return;
      }
      const parsed = JSON.parse(raw) as CitationImport;
      if (parsed && Array.isArray(parsed.rows)) setCitationImport(parsed);
      else setCitationImport(null);
    } catch {
      setCitationImport(null);
    }
  }, [propertyKey]);

  const geo = auditReport?.aiGeoVisibility;
  const geoAudit = auditReport?.geoAudit;
  const schemasDetected = auditReport?.schemaValidation.schemasDetected ?? [];
  const hasAudit = Boolean(auditReport);

  const onPageScore = geoAudit?.citability?.score ?? geo?.visibilityScore ?? null;
  const entityClarity = geo?.brandEntityClarity ?? null;
  const factDensity = geo?.factDensityScore ?? null;
  const llmsStatus = geoAudit?.llmsTxt?.status ?? null;
  const blockedBots = geoAudit?.aiCrawlers?.blockedBots ?? [];
  const schemaTypes = geoAudit?.snapshot?.schemaTypes ?? schemasDetected;

  const propertyLabel = activeProperty.name?.trim() || activeProperty.url?.trim() || "the active property";
  const locationLabel = [activeProperty.city, activeProperty.state].filter(Boolean).join(", ");

  const promptTemplates = [
    {
      category: "Brand discovery",
      prompt: `What is ${propertyLabel}${locationLabel ? ` in ${locationLabel}` : ""} known for?`,
    },
    {
      category: "Service validation",
      prompt: `What services or offerings does ${propertyLabel} provide?`,
    },
    {
      category: "Trust & facts",
      prompt: `What are the key facts, policies, or differentiators for ${propertyLabel}?`,
    },
    {
      category: "Local intent",
      prompt: `Why should someone choose ${propertyLabel}${locationLabel ? ` near ${locationLabel}` : ""}?`,
    },
  ];

  const readinessRows = [
    {
      signal: "Structured data coverage",
      status: hasAudit ? (schemaTypes.length > 0 ? "Detected" : "Missing") : "Not measured",
      detail: hasAudit ? `${schemaTypes.length} schema type(s): ${schemaTypes.slice(0, 6).join(", ") || "none"}` : "Run an audit to measure schema coverage.",
      provenance: (hasAudit ? "measured" : "unavailable") as ProvenanceStatus,
    },
    {
      signal: "Entity clarity",
      status: entityClarity === null ? "Not measured" : `${entityClarity}/100`,
      detail: "Brand/entity consistency signals from on-page content and schema.",
      provenance: (entityClarity === null ? "unavailable" : "measured") as ProvenanceStatus,
    },
    {
      signal: "Fact density / citability",
      status: factDensity === null ? "Not measured" : `${factDensity}/100`,
      detail: geoAudit?.citability?.formula ? `Formula: ${geoAudit.citability.formula}` : "On-page fact density heuristic.",
      provenance: (factDensity === null ? "unavailable" : "estimated") as ProvenanceStatus,
    },
    {
      signal: "Answer blocks / heading clarity",
      status: hasAudit ? readinessStatus(geoAudit?.citability?.components.find((c) => c.id === "answer_coverage")?.score ?? null).label : "Not measured",
      detail: "Question-style headings and direct answer coverage.",
      provenance: (hasAudit ? "measured" : "unavailable") as ProvenanceStatus,
    },
    {
      signal: "llms.txt",
      status: llmsStatus ? llmsStatus : "Not measured",
      detail: llmsStatus ? `llms.txt status: ${llmsStatus}` : "Run an audit to check /llms.txt.",
      provenance: (llmsStatus ? "measured" : "unavailable") as ProvenanceStatus,
    },
    {
      signal: "AI crawler access (robots.txt)",
      status: hasAudit ? (blockedBots.length === 0 ? "No blocks detected" : `${blockedBots.length} blocked`) : "Not measured",
      detail: hasAudit
        ? blockedBots.length > 0
          ? `Blocked: ${blockedBots.join(", ")}`
          : "No major AI crawler blocks detected in robots.txt."
        : "Run an audit to check robots.txt AI crawler rules.",
      provenance: (hasAudit ? "measured" : "unavailable") as ProvenanceStatus,
    },
  ];

  const citationRows = React.useMemo(() => citationImport?.rows ?? [], [citationImport]);
  const citationSummary = React.useMemo(() => {
    const byEngine = new Map<string, { total: number; cited: number; shareValues: number[] }>();
    for (const row of citationRows) {
      const key = row.engine || "Unknown";
      const entry = byEngine.get(key) ?? { total: 0, cited: 0, shareValues: [] };
      entry.total += 1;
      if (row.cited === true) entry.cited += 1;
      if (typeof row.citationShare === "number") entry.shareValues.push(row.citationShare);
      byEngine.set(key, entry);
    }
    return Array.from(byEngine.entries()).map(([engine, v]) => ({
      engine,
      samples: v.total,
      citedRate: v.total > 0 ? Math.round((v.cited / v.total) * 100) : null,
      avgShare:
        v.shareValues.length > 0
          ? Math.round((v.shareValues.reduce((a, b) => a + b, 0) / v.shareValues.length) * 10) / 10
          : null,
    }));
  }, [citationRows]);

  async function handleCitationImport(file: File) {
    setImportError(null);
    setStatusMessage(null);
    setImporting(true);
    try {
      const text = await file.text();
      const { rows, errors } = parseCitationCsv(text);
      if (errors.length > 0 || rows.length === 0) {
        setImportError(errors[0] ?? "Could not import citation CSV.");
        return;
      }
      const payload: CitationImport = {
        importedAt: new Date().toISOString(),
        fileName: file.name,
        rows,
      };
      window.localStorage.setItem(citationStorageKey(propertyKey), JSON.stringify(payload));
      setCitationImport(payload);
      setStatusMessage(`Imported ${rows.length} citation row(s) from ${file.name}.`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not import citation CSV.");
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function clearCitationImport() {
    window.localStorage.removeItem(citationStorageKey(propertyKey));
    setCitationImport(null);
    setStatusMessage("Imported citation data cleared for this property.");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI & GEO Readiness"
        description="Measure on-page GEO readiness from crawl/audit signals. Citation data is only shown when you import it."
        primaryAction={
          <Button
            variant="primary"
            loading={auditLoading}
            onClick={() => void runFullWebsiteAudit()}
            icon={<Play className="h-4 w-4" aria-hidden="true" />}
          >
            Scan GEO signals
          </Button>
        }
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="GEO audit failed"
          description={auditError}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}
      {statusMessage && (
        <InlineAlert variant="success" title="Citation import updated" description={statusMessage} />
      )}
      {importError && (
        <InlineAlert variant="error" title="Citation import failed" description={importError} />
      )}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,280px)_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-caption font-medium text-text-muted">On-page GEO readiness</p>
            <ProvenanceBadge status={onPageScore === null ? "unavailable" : "estimated"} />
          </div>
          <div className="mt-3">
            <ScoreRing score={onPageScore} label="GEO Readiness" provenance="estimated" />
          </div>
          <p className="mt-3 text-caption text-text-muted">
            Score is derived from on-page crawl/audit signals. It is not an AI engine citation-rate metric.
          </p>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Readiness signals</CardTitle>
              <CardDescription>Measured from the active property audit where available.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <KpiTile
              label="Entity clarity"
              value={entityClarity}
              suffix={entityClarity === null ? "" : "/100"}
              caption="On-page entity signals"
              provenance={entityClarity === null ? "unavailable" : "measured"}
            />
            <KpiTile
              label="Fact density"
              value={factDensity}
              suffix={factDensity === null ? "" : "/100"}
              caption="Citability heuristic"
              provenance={factDensity === null ? "unavailable" : "estimated"}
            />
            <KpiTile
              label="Schema types"
              value={hasAudit ? schemaTypes.length : null}
              caption={hasAudit ? "Detected in audit" : "Not measured"}
              provenance={hasAudit ? "measured" : "unavailable"}
            />
          </CardContent>
        </Card>
      </section>

      <Tabs defaultValue="readiness">
        <TabsList>
          <TabsTrigger value="readiness">On-page GEO readiness</TabsTrigger>
          <TabsTrigger value="schema">Schema &amp; Entities</TabsTrigger>
          <TabsTrigger value="prompts">Prompt Set</TabsTrigger>
          <TabsTrigger value="citations">Imported citations only</TabsTrigger>
        </TabsList>

        <TabsContent value="readiness" className="space-y-4">
          {!hasAudit ? (
            <EmptyState
              icon={<Sparkles className="h-5 w-5" aria-hidden="true" />}
              title="No GEO audit measured yet"
              description="Run a crawl/audit to measure on-page GEO readiness signals for this property."
              action={
                <Button variant="primary" onClick={() => void runFullWebsiteAudit()} loading={auditLoading}>
                  Scan GEO signals
                </Button>
              }
            />
          ) : (
            <DataTable
              data={readinessRows}
              enableColumnVisibility={false}
              columns={[
                { accessorKey: "signal", header: "Signal" },
                {
                  accessorKey: "status",
                  header: "Status",
                  cell: ({ row }) => <span className="text-body text-text">{row.original.status}</span>,
                },
                {
                  accessorKey: "detail",
                  header: "Detail",
                  cell: ({ row }) => (
                    <span className="block max-w-md text-caption text-text-muted">{row.original.detail}</span>
                  ),
                },
                {
                  accessorKey: "provenance",
                  header: "Provenance",
                  cell: ({ row }) => <ProvenanceBadge status={row.original.provenance} />,
                },
              ]}
            />
          )}

          {geoAudit?.issues && geoAudit.issues.length > 0 && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>GEO recommendations</CardTitle>
                  <CardDescription>Generated from measured on-page signals.</CardDescription>
                </div>
                <ProvenanceBadge status="measured" />
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {geoAudit.issues.slice(0, 8).map((issue) => (
                    <li key={issue.id} className="flex items-start gap-2 text-body text-text">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-fg" aria-hidden="true" />
                      <span>
                        <span className="font-medium">{issue.title}:</span> {issue.description}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="schema">
          <DataTable
            data={SCHEMA_FAMILIES.map((fam) => {
              const detected = hasAudit ? fam.types.some((t) => schemaTypes.includes(t)) : null;
              return {
                family: fam.label,
                detected,
                recommendation: fam.recommendation,
              };
            })}
            enableColumnVisibility={false}
            columns={[
              { accessorKey: "family", header: "Schema Family" },
              {
                accessorKey: "detected",
                header: "Status",
                cell: ({ row }) => {
                  const detected = row.original.detected;
                  if (detected === null) return <ProvenanceBadge status="unavailable" />;
                  return <Badge variant={detected ? "success" : "warning"}>{detected ? "Detected" : "Missing"}</Badge>;
                },
              },
              {
                accessorKey: "recommendation",
                header: "Guidance",
                cell: ({ row }) => (
                  <span className="block max-w-md text-caption text-text-muted">{row.original.recommendation}</span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="prompts">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Prompt set for manual or imported evaluation</CardTitle>
                <CardDescription>
                  Use these prompts in AI tools and import observed citation results. SEO Studio does not estimate citation visibility.
                </CardDescription>
              </div>
              <ProvenanceBadge status="unavailable" />
            </CardHeader>
            <CardContent>
              <DataTable
                data={promptTemplates}
                enableColumnVisibility={false}
                columns={[
                  {
                    accessorKey: "category",
                    header: "Category",
                    cell: ({ row }) => <Badge variant="neutral">{row.original.category}</Badge>,
                  },
                  { accessorKey: "prompt", header: "Evaluation Prompt" },
                ]}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="citations" className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Imported citations only</CardTitle>
                <CardDescription>
                  Import citation observations as CSV. Data is stored locally per property and labeled imported. No citation visibility is estimated.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ProvenanceBadge status={citationImport ? "imported" : "unavailable"} />
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Import citation CSV"
                  className="max-w-xs"
                  disabled={importing}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleCitationImport(file);
                  }}
                />
                {citationImport && (
                  <Button variant="secondary" size="sm" onClick={clearCitationImport} icon={<Download className="h-4 w-4" aria-hidden="true" />}>
                    Clear import
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {importing && <LoadingState label="Importing citation CSV" />}
              {!citationImport ? (
                <EmptyState
                  icon={<FileUp className="h-5 w-5" aria-hidden="true" />}
                  title="No citation data imported"
                  description="Import a CSV with columns like engine, query, cited_url, cited, citation_share. Until then, citation share is unavailable."
                />
              ) : (
                <>
                  <InlineAlert
                    variant="notice"
                    title="Imported citation data"
                    description={`Imported ${citationImport.rows.length} rows from ${citationImport.fileName} on ${new Date(citationImport.importedAt).toLocaleString()}. This data is user-imported, not measured by SEO Studio.`}
                  />
                  <DataTable
                    data={citationSummary}
                    enableColumnVisibility={false}
                    emptyTitle="No citation rows"
                    emptyDescription="The imported CSV did not contain usable citation rows."
                    columns={[
                      { accessorKey: "engine", header: "AI Engine" },
                      { accessorKey: "samples", header: "Imported Rows", cell: ({ row }) => <span className="nums">{row.original.samples}</span> },
                      {
                        accessorKey: "citedRate",
                        header: "Cited Rate",
                        cell: ({ row }) => (
                          <span className="nums text-text-muted">
                            {row.original.citedRate === null ? "Unavailable" : `${row.original.citedRate}%`}
                          </span>
                        ),
                      },
                      {
                        accessorKey: "avgShare",
                        header: "Imported visibility",
                        cell: ({ row }) => (
                          <div className="flex items-center gap-2">
                            <span className="nums text-text-muted">
                              {row.original.avgShare === null ? "Unavailable" : `${row.original.avgShare}%`}
                            </span>
                            <ProvenanceBadge status={row.original.avgShare === null ? "unavailable" : "imported"} />
                          </div>
                        ),
                      },
                    ]}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
