"use client";

import * as React from "react";
import { FileUp, Play, Search, Trash2 } from "lucide-react";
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
  TrendChart,
} from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/index";

const gscRowSchema = z.object({
  query: z.string().trim().min(1, "Query is required"),
  clicks: z.coerce.number().finite().min(0).default(0),
  impressions: z.coerce.number().finite().min(0).default(0),
  ctr: z
    .string()
    .trim()
    .default("0")
    .transform((v) => {
      const n = Number(v.replace(/%$/, ""));
      if (!Number.isFinite(n)) return 0;
      return n > 1 ? n / 100 : n;
    }),
  position: z.coerce.number().finite().min(0).default(0),
});

export type GscImportedRow = {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type GscImportPayload = {
  importedAt: string;
  fileName: string;
  rows: GscImportedRow[];
};

function propertyKey(name: string, url: string) {
  const base = (url || name || "default").trim().toLowerCase();
  return base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
}

export function gscStorageKey(property: string) {
  return `seo_studio_gsc_import_v1:${property}`;
}

function pick(raw: Record<string, string>, keys: string[]) {
  for (const k of keys) {
    const v = raw[k];
    if (v !== undefined && v !== "") return v;
  }
  return "";
}

export function parseGscPerformanceCsv(text: string): { rows: GscImportedRow[]; errors: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"),
  });
  const errors = parsed.errors.slice(0, 3).map((e) => `Row ${e.row ?? "?"}: ${e.message}`);
  const rows: GscImportedRow[] = [];
  parsed.data.forEach((raw, idx) => {
    const candidate = {
      query: pick(raw, ["query", "top_queries", "top_query", "queries", "search_query"]),
      clicks: pick(raw, ["clicks"]),
      impressions: pick(raw, ["impressions"]),
      ctr: pick(raw, ["ctr", "click_through_rate"]),
      position: pick(raw, ["position", "average_position", "avg_position"]),
    };
    const hasAny = Object.values(candidate).some((v) => String(v).trim());
    if (!hasAny) return;
    const res = gscRowSchema.safeParse(candidate);
    if (!res.success) {
      errors.push(`Row ${idx + 2}: ${res.error.issues[0]?.message ?? "Invalid row"}`);
      return;
    }
    rows.push({
      query: res.data.query,
      clicks: Math.round(res.data.clicks),
      impressions: Math.round(res.data.impressions),
      ctr: Math.max(0, Math.min(1, res.data.ctr)),
      position: Math.max(0, res.data.position),
    });
  });
  if (rows.length === 0) {
    errors.push("No valid GSC rows found. Expected columns: Query, Clicks, Impressions, CTR, Position.");
  }
  return { rows, errors };
}

export function SearchConsoleClient() {
  const { activeProperty, auditReport, auditHistory, auditLoading, auditError, runFullWebsiteAudit } = useWorkspace();
  const [search, setSearch] = React.useState("");
  const [imported, setImported] = React.useState<GscImportPayload | null>(null);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [showConnected, setShowConnected] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  const pKey = React.useMemo(() => propertyKey(activeProperty.name, activeProperty.url), [activeProperty.name, activeProperty.url]);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(gscStorageKey(pKey));
      setImported(raw ? (JSON.parse(raw) as GscImportPayload) : null);
    } catch {
      setImported(null);
    }
    setShowConnected(false);
  }, [pKey]);

  const connected = auditReport?.searchConsole;
  const connectedAvailable = Boolean(connected?.isConnected);
  const useImported = Boolean(imported) && !showConnected;
  const activeRows: GscImportedRow[] = React.useMemo(
    () =>
      useImported
        ? imported?.rows ?? []
        : connected?.topQueries?.map((q) => ({
            query: q.query,
            clicks: q.clicks,
            impressions: q.impressions,
            ctr: q.ctr,
            position: q.position,
          })) ?? [],
    [useImported, imported, connected]
  );

  const filteredQueries = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeRows;
    return activeRows.filter((r) => r.query.toLowerCase().includes(q));
  }, [activeRows, search]);

  const totals = React.useMemo(() => {
    if (useImported) {
      const clicks = activeRows.reduce((s, r) => s + r.clicks, 0);
      const impressions = activeRows.reduce((s, r) => s + r.impressions, 0);
      const ctr = impressions > 0 ? clicks / impressions : 0;
      const position =
        activeRows.length > 0 ? activeRows.reduce((s, r) => s + r.position, 0) / activeRows.length : 0;
      return { clicks, impressions, ctr, position, count: activeRows.length };
    }
    return {
      clicks: connected?.totalClicks ?? 0,
      impressions: connected?.totalImpressions ?? 0,
      ctr: connected?.averageCtr ?? 0,
      position: connected?.averagePosition ?? 0,
      count: connected?.topQueries?.length ?? 0,
    };
  }, [activeRows, connected, useImported]);

  async function handleImport(file: File) {
    setImportError(null);
    setStatusMessage(null);
    setImporting(true);
    try {
      const text = await file.text();
      const { rows, errors } = parseGscPerformanceCsv(text);
      if (errors.length > 0 || rows.length === 0) {
        setImportError(errors[0] ?? "Could not import GSC CSV.");
        return;
      }
      const payload: GscImportPayload = { importedAt: new Date().toISOString(), fileName: file.name, rows };
      window.localStorage.setItem(gscStorageKey(pKey), JSON.stringify(payload));
      setImported(payload);
      setShowConnected(false);
      setStatusMessage(`Imported ${rows.length} query row(s) from ${file.name}.`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not import GSC CSV.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function clearImport() {
    window.localStorage.removeItem(gscStorageKey(pKey));
    setImported(null);
    setStatusMessage("Imported Search Console data cleared for this property.");
  }

  const provenance = useImported ? "imported" : connectedAvailable ? "measured" : "unavailable";
  const hasData = useImported ? activeRows.length > 0 : connectedAvailable;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Search Console"
        description="Import GSC Performance CSV data per property, or use a connected source when explicitly selected."
        primaryAction={
          <Button
            variant="secondary"
            loading={auditLoading}
            onClick={() => void runFullWebsiteAudit()}
            icon={<Play className="h-4 w-4" aria-hidden="true" />}
          >
            Refresh audit
          </Button>
        }
      />

      {auditError && (
        <InlineAlert
          variant="error"
          title="Could not refresh audit"
          description={auditError}
          onRetry={() => void runFullWebsiteAudit()}
        />
      )}
      {statusMessage && <InlineAlert variant="success" title="Search Console import updated" description={statusMessage} />}
      {importError && <InlineAlert variant="error" title="Search Console import failed" description={importError} />}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Data source</CardTitle>
            <CardDescription>Imported CSV is stored locally per property. Connected Search Console is opt-in and labeled.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge status={provenance} />
            <Input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              aria-label="Import Search Console CSV"
              className="max-w-xs"
              disabled={importing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImport(file);
              }}
            />
            {imported && (
              <Button variant="secondary" size="sm" onClick={clearImport} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}>
                Clear import
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2" aria-live="polite">
          <Button variant={useImported ? "primary" : "secondary"} size="sm" onClick={() => setShowConnected(false)} disabled={!imported}>
            Imported CSV {imported ? "(active when selected)" : "(none)"}
          </Button>
          <Button
            variant={!useImported && connectedAvailable ? "primary" : "secondary"}
            size="sm"
            onClick={() => setShowConnected(true)}
            disabled={!connectedAvailable}
          >
            Connected Search Console (opt-in)
          </Button>
          {!connectedAvailable && (
            <span className="self-center text-caption text-text-muted">No connected Search Console data in the latest audit.</span>
          )}
        </CardContent>
      </Card>

      {importing && <LoadingState label="Importing Search Console CSV" />}

      {!hasData ? (
        <EmptyState
          icon={<FileUp className="h-5 w-5" aria-hidden="true" />}
          title="No Search Console data available"
          description="Import a standard GSC Performance CSV (Query, Clicks, Impressions, CTR, Position), or run an audit with a connected Search Console source and opt in."
          action={
            <Button variant="primary" size="sm" onClick={() => fileRef.current?.click()} icon={<FileUp className="h-4 w-4" aria-hidden="true" />}>
              Import CSV
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile
              label="Clicks"
              value={totals.clicks}
              caption={useImported ? "Imported CSV" : `Last ${connected?.periodDays ?? 28} days (connected)`}
              provenance={useImported ? "imported" : "measured"}
            />
            <KpiTile
              label="Impressions"
              value={totals.impressions}
              caption={useImported ? "Imported CSV" : `Last ${connected?.periodDays ?? 28} days (connected)`}
              provenance={useImported ? "imported" : "measured"}
            />
            <KpiTile
              label="Average CTR"
              value={Number((totals.ctr * 100).toFixed(2))}
              suffix="%"
              caption={useImported ? "Imported CSV" : "Connected"}
              provenance={useImported ? "imported" : "measured"}
            />
            <KpiTile
              label="Average Position"
              value={Number(totals.position.toFixed(1))}
              caption={useImported ? "Imported CSV" : "Connected"}
              provenance={useImported ? "imported" : "measured"}
            />
          </div>

          {!useImported && connectedAvailable && (
            <TrendChart
              data={auditHistory}
              title="Audit & Search Health History"
              description={`Connected property: ${connected?.siteUrl ?? activeProperty.url}`}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-heading text-text">Top Queries</h2>
              <ProvenanceBadge status={provenance} />
              {!useImported && (connected?.cannibalizationDetectedCount ?? 0) > 0 && (
                <Badge variant="warning">{connected?.cannibalizationDetectedCount} conflicts</Badge>
              )}
            </div>
            <div className="w-full sm:w-64">
              <Input
                type="search"
                placeholder="Filter queries..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter Search Console queries"
              />
            </div>
          </div>

          <DataTable
            data={filteredQueries}
            emptyTitle="No Search Console queries returned"
            emptyDescription="Verify the imported CSV or broaden the query filter."
            columns={[
              { accessorKey: "query", header: "Query" },
              { accessorKey: "clicks", header: "Clicks", cell: ({ row }) => <span className="nums">{row.original.clicks.toLocaleString()}</span> },
              { accessorKey: "impressions", header: "Impressions", cell: ({ row }) => <span className="nums">{row.original.impressions.toLocaleString()}</span> },
              { accessorKey: "ctr", header: "CTR", cell: ({ row }) => <span className="nums">{(row.original.ctr * 100).toFixed(2)}%</span> },
              { accessorKey: "position", header: "Position", cell: ({ row }) => <span className="nums">{row.original.position.toFixed(1)}</span> },
            ]}
          />

          {useImported && imported && (
            <InlineAlert
              variant="notice"
              title="Imported Search Console data"
              description={`Imported ${imported.rows.length} rows from ${imported.fileName} on ${new Date(imported.importedAt).toLocaleString()}. Metrics are labeled imported.`}
            />
          )}
        </>
      )}
    </div>
  );
}