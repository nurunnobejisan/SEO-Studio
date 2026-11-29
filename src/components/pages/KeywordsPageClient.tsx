"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Copy, Download, PenSquare, Search, Upload } from "lucide-react";
import { EmptyState, FilterTabs, KdPill, KpiTile, PageHeader } from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Input, SelectField, SelectItem, toast } from "@/components/ui/index";
import { TRAINED_KEYWORD_DELIVERABLES } from "@/data/trained-keyword-matrices";
import { DEMO_SAMPLES, DEMO_SELECTOR_LABEL, toDemoDataset } from "@/lib/keywords/demo";
import { normalizePropertyIdentity, propertyDisplayName, propertyIdentityKey } from "@/lib/keywords/identity";
import {
  DEMO_BANNER_TEXT,
  DEMO_PROPERTY_LABEL,
  PROVENANCE_LABELS,
  UNAVAILABLE_METRIC,
  propertyEmptyMessage,
  type KeywordDataset,
  type KeywordRow,
} from "@/lib/keywords/schemas";
import { readKeywordDataset, upsertKeywordRows } from "@/lib/keywords/store";
import { KeywordsDiscoveryDialog } from "./KeywordsDiscoveryDialog";
import { KeywordsImportDialog } from "./KeywordsImportDialog";

export interface KeywordsPageClientProps {
  /** Test/dev entry point; never changes which property's data is persisted. */
  initialView?: "property" | "demo";
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

export function KeywordsPageClient({ initialView = "property" }: KeywordsPageClientProps) {
  const { activeProperty } = useWorkspace();

  const identity = React.useMemo(
    () => normalizePropertyIdentity({ name: activeProperty.name, url: activeProperty.url }),
    [activeProperty.name, activeProperty.url],
  );
  const identityKey = propertyIdentityKey(identity);
  const displayProperty = propertyDisplayName(activeProperty);

  // Datasets are keyed by the exact property identity, so a render can never
  // fall back to another property's stored rows.
  const [datasets, setDatasets] = React.useState<Record<string, KeywordDataset | null>>({});
  const [demoMode, setDemoMode] = React.useState(initialView === "demo");
  const [demoSampleId, setDemoSampleId] = React.useState(TRAINED_KEYWORD_DELIVERABLES[0].id);
  const [search, setSearch] = React.useState("");
  const [bucket, setBucket] = React.useState("all");
  const [kdTier, setKdTier] = React.useState("all");
  const [expandedRow, setExpandedRow] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [discoveryOpen, setDiscoveryOpen] = React.useState(false);

  const lastIdentityKey = React.useRef(identityKey);
  React.useEffect(() => {
    if (lastIdentityKey.current !== identityKey) {
      lastIdentityKey.current = identityKey;
      setDemoMode(false);
      setSearch("");
      setBucket("all");
      setKdTier("all");
      setExpandedRow(null);
    }
    setDatasets((prev) =>
      Object.prototype.hasOwnProperty.call(prev, identityKey)
        ? prev
        : { ...prev, [identityKey]: readKeywordDataset(identity) },
    );
  }, [identity, identityKey]);

  const demoDataset = React.useMemo(
    () =>
      toDemoDataset(
        TRAINED_KEYWORD_DELIVERABLES.find((deliverable) => deliverable.id === demoSampleId) ??
          TRAINED_KEYWORD_DELIVERABLES[0],
      ),
    [demoSampleId],
  );
  const dataset = Object.prototype.hasOwnProperty.call(datasets, identityKey) ? datasets[identityKey] : null;
  const rows = React.useMemo(
    () => (demoMode ? demoDataset.rows : (dataset?.rows ?? [])),
    [demoMode, demoDataset, dataset]
  );

  const buckets = React.useMemo(() => {
    const unique = new Set<string>();
    rows.forEach((row) => unique.add(row.bucketName));
    return [...unique].sort();
  }, [rows]);

  const filteredRows = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (bucket !== "all" && row.bucketName !== bucket) return false;
      // "unavailable" KD is not low, moderate, or competitive.
      if (kdTier !== "all" && row.kd === null) return false;
      if (kdTier === "low" && row.kd !== null && row.kd >= 35) return false;
      if (kdTier === "moderate" && row.kd !== null && (row.kd < 35 || row.kd > 45)) return false;
      if (kdTier === "competitive" && row.kd !== null && row.kd <= 45) return false;
      if (
        query &&
        !row.keyword.toLowerCase().includes(query) &&
        !row.bucketName.toLowerCase().includes(query) &&
        !(row.pagePath ?? "").toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, bucket, kdTier, search]);

  const volumes = filteredRows.map((row) => row.volume).filter((value): value is number => value !== null);
  const totalVolume = volumes.length ? volumes.reduce((sum, value) => sum + value, 0) : null;
  const kds = filteredRows.map((row) => row.kd).filter((value): value is number => value !== null);
  const avgKd = kds.length ? Math.round(kds.reduce((sum, value) => sum + value, 0) / kds.length) : null;
  const lowKdRatio = kds.length ? Math.round((kds.filter((value) => value <= 45).length / kds.length) * 100) : null;
  const strategyScore = React.useMemo(() => {
    if (rows.length === 0) return null;
    const volPoints = Math.min(20, Math.round(((totalVolume ?? 0) / 10_000) * 20));
    const ratioPoints = Math.min(20, Math.round(((lowKdRatio ?? 0) / 100) * 20));
    const depthPoints = Math.min(20, Math.round(rows.length * 3.5));
    const bucketPoints = Math.min(20, buckets.length * 4);
    return Math.min(100, volPoints + ratioPoints + depthPoints + 20 + bucketPoints);
  }, [rows.length, totalVolume, lowKdRatio, buckets.length]);
  const topAnchorRank = rows.find((row) => row.position)?.position ?? null;

  const propertyContext = [
    activeProperty.brand,
    [activeProperty.city, activeProperty.state].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
  const headerDescription = demoMode
    ? DEMO_BANNER_TEXT
    : propertyContext
      ? `${displayProperty} · ${propertyContext}`
      : displayProperty;

  function commitRows(incoming: KeywordRow[], sourceName: string) {
    if (demoMode) setDemoMode(false);
    const next = upsertKeywordRows(identity, incoming, { sources: [sourceName] });
    setDatasets((prev) => ({ ...prev, [identityKey]: next }));
  }

  function handleCopyTsv() {
    const tsv = [
      ["Keyword", "Bucket", "Volume", "KD", "Position", "Intent", "Source", "Evidence"].join("\t"),
      ...filteredRows.map((row) =>
        [
          row.keyword,
          row.bucketName,
          row.volume ?? UNAVAILABLE_METRIC,
          row.kd ?? UNAVAILABLE_METRIC,
          row.position ?? UNAVAILABLE_METRIC,
          row.intent ?? UNAVAILABLE_METRIC,
          PROVENANCE_LABELS[row.provenance],
          row.evidence.join(" | "),
        ].join("\t"),
      ),
    ].join("\n");
    void navigator.clipboard?.writeText(tsv);
    toast.success("Copied keyword research to clipboard");
  }

  function handleExportCsv() {
    const csv = [
      ["Keyword", "Bucket", "Volume", "KD", "Position", "Intent", "Source", "Evidence"]
        .map(csvCell)
        .join(","),
      ...filteredRows.map((row) =>
        [
          row.keyword,
          row.bucketName,
          row.volume,
          row.kd,
          row.position,
          row.intent,
          PROVENANCE_LABELS[row.provenance],
          row.evidence.join(" | "),
        ]
          .map(csvCell)
          .join(","),
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(demoMode ? DEMO_PROPERTY_LABEL : displayProperty).replace(/\s+/g, "_")}_Keywords.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {demoMode && (
        <div
          role="status"
          className="surface-card flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft px-4 py-3"
        >
          <Badge variant="warning" dot>
            {DEMO_PROPERTY_LABEL}
          </Badge>
          <span className="text-caption font-medium text-warning-fg">{DEMO_BANNER_TEXT}</span>
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setDemoMode(false)}>
            Back to active property
          </Button>
        </div>
      )}

      <PageHeader
        title="Keyword Research"
        description={headerDescription}
        meta={demoMode ? <Badge variant="warning">Sample data</Badge> : undefined}
        secondaryActions={[
          {
            label: "Import CSV",
            onClick: () => setImportOpen(true),
            icon: <Upload className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            label: "Keyword Discovery",
            onClick: () => setDiscoveryOpen(true),
            icon: <Search className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            label: "Copy TSV",
            onClick: handleCopyTsv,
            icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            label: "Export CSV",
            onClick: handleExportCsv,
            icon: <Download className="h-3.5 w-3.5" aria-hidden="true" />,
          },
        ]}
        primaryAction={
          <Button variant="primary" asChild icon={<PenSquare className="h-4 w-4" aria-hidden="true" />}>
            <Link href="/keywords/matrix">Open Matrix Studio</Link>
          </Button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title="No keyword data yet"
          description={propertyEmptyMessage(displayProperty)}
          action={
            <Button variant="primary" onClick={() => setImportOpen(true)}>
              Import keywords
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <KpiTile
              label="Strategy score"
              value={strategyScore}
              suffix="/100"
              caption={demoMode ? "Demo sample — not active property data" : "Heuristic score"}
              provenance="estimated"
            />
            <KpiTile
              label="Monthly demand"
              value={totalVolume}
              caption={demoMode ? "Demo sample — not active property data" : "Only measured volume"}
              provenance={demoMode ? "estimated" : "imported"}
            />
            <KpiTile
              label="Average KD"
              value={avgKd}
              caption={demoMode ? "Demo sample — not active property data" : avgKd === null ? "KD unavailable" : undefined}
              provenance={demoMode ? "estimated" : avgKd === null ? "unavailable" : "imported"}
            />
            <KpiTile
              label="Low-KD ratio"
              value={lowKdRatio}
              suffix="%"
              caption={demoMode ? "Demo sample — not active property data" : "KD <= 45 (measured only)"}
              provenance={demoMode ? "estimated" : "imported"}
            />
            <KpiTile
              label="Top anchor rank"
              value={topAnchorRank}
              caption={demoMode ? "Demo sample — not active property data" : undefined}
              provenance={demoMode ? "estimated" : topAnchorRank === null ? "unavailable" : "imported"}
            />
          </section>

          <div className="surface-card grid gap-3 p-4 md:grid-cols-5">
            <SelectField
              label="Data source"
              value={demoMode ? "demo" : "property"}
              onValueChange={(value) => {
                setDemoMode(value === "demo");
                setBucket("all");
              }}
            >
              <SelectItem value="property">{`Active property — ${displayProperty}`}</SelectItem>
              <SelectItem value="demo">{DEMO_SELECTOR_LABEL}</SelectItem>
            </SelectField>

            {demoMode && (
              <SelectField
                label="Demo sample (not active property)"
                value={demoSampleId}
                onValueChange={(value) => {
                  setDemoSampleId(value);
                  setBucket("all");
                }}
              >
                {DEMO_SAMPLES.map((sample) => (
                  <SelectItem key={sample.id} value={sample.id}>
                    {sample.label}
                  </SelectItem>
                ))}
              </SelectField>
            )}

            <SelectField label="Bucket" value={bucket} onValueChange={setBucket}>
              <SelectItem value="all">All Buckets</SelectItem>
              {buckets.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectField>

            <div className="space-y-1.5">
              <span className="block text-caption font-medium text-text-muted">KD Threshold</span>
              <FilterTabs
                value={kdTier}
                onChange={setKdTier}
                layoutId="kw-kd-filter"
                options={[
                  { id: "all", label: "All" },
                  { id: "low", label: "<35" },
                  { id: "moderate", label: "35–45" },
                  { id: "competitive", label: ">45" },
                ]}
              />
            </div>

            <Input
              label="Search"
              type="search"
              placeholder="Keyword, bucket, or path..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-border bg-surface-2">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 text-overline uppercase text-text-muted">Keyword</th>
                    <th scope="col" className="px-4 py-2.5 text-overline uppercase text-text-muted">Bucket</th>
                    <th scope="col" className="px-4 py-2.5 text-right text-overline uppercase text-text-muted">Volume</th>
                    <th scope="col" className="px-4 py-2.5 text-right text-overline uppercase text-text-muted">KD</th>
                    <th scope="col" className="px-4 py-2.5 text-overline uppercase text-text-muted">Source</th>
                    <th scope="col" className="px-4 py-2.5 text-overline uppercase text-text-muted">Page / Position</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredRows.map((row) => {
                    const key = `${row.id}-${row.keyword}`;
                    const expanded = expandedRow === key;
                    return (
                      <React.Fragment key={key}>
                        <tr
                          onClick={() => setExpandedRow(expanded ? null : key)}
                          className="cursor-pointer transition-colors hover:bg-surface-2"
                        >
                          <td className="px-4 py-3 text-table font-medium text-text">
                            <span className="inline-flex items-center gap-2">
                              {expanded ? (
                                <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-text-muted" aria-hidden="true" />
                              )}
                              <span>{row.keyword}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-table">
                            <Badge variant="neutral">{row.bucketName}</Badge>
                          </td>
                          <td className="nums px-4 py-3 text-right text-table text-text">
                            {row.volume === null ? (
                              <span className="text-text-subtle">{UNAVAILABLE_METRIC}</span>
                            ) : (
                              row.volume.toLocaleString()
                            )}
                          </td>
                          <td className="px-4 py-3 text-right text-table">
                            {row.kd === null ? (
                              <span className="text-caption text-text-subtle">{UNAVAILABLE_METRIC}</span>
                            ) : (
                              <KdPill kd={row.kd} />
                            )}
                          </td>
                          <td className="px-4 py-3 text-table">
                            <Badge
                              variant={
                                row.provenance === "demo"
                                  ? "warning"
                                  : row.provenance === "discovered"
                                    ? "notice"
                                    : "success"
                              }
                            >
                              {PROVENANCE_LABELS[row.provenance]}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-caption text-text-muted">
                            <span className="block font-mono">{row.pagePath ?? UNAVAILABLE_METRIC}</span>
                            <span className="block">{row.position ?? UNAVAILABLE_METRIC}</span>
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-surface-2/60">
                            <td colSpan={6} className="px-4 py-4">
                              <div className="grid gap-4 md:grid-cols-2">
                                <div className="rounded border border-border bg-surface p-3.5">
                                  <p className="text-overline uppercase text-text-muted">Demand grounding</p>
                                  <p className="mt-1.5 max-w-[72ch] text-body text-text">
                                    {row.rationale ??
                                      (row.evidence.length
                                        ? `Deterministic candidate from ${row.evidence.length} crawled page${row.evidence.length === 1 ? "" : "s"}. Volume and KD are unavailable.`
                                        : "No measured demand supplied for this keyword.")}
                                  </p>
                                </div>
                                <div className="rounded border border-border bg-surface p-3.5">
                                  <p className="text-overline uppercase text-text-muted">On-page guidance</p>
                                  <p className="mt-1.5 max-w-[72ch] text-body text-text">
                                    {row.placement ??
                                      (row.intent ? `Detected intent: ${row.intent}.` : "No placement guidance supplied.")}
                                  </p>
                                  {row.evidence.length > 0 && (
                                    <p className="mt-2 break-all font-mono text-caption text-text-muted">
                                      {row.evidence.join(" · ")}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <KeywordsImportDialog open={importOpen} onOpenChange={setImportOpen} onImported={commitRows} />
      <KeywordsDiscoveryDialog
        open={discoveryOpen}
        onOpenChange={setDiscoveryOpen}
        defaultUrl={activeProperty.url}
        onDiscovered={commitRows}
      />
    </div>
  );
}
