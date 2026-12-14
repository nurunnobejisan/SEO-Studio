"use client";

import { V4CommandCenter } from "./V4CommandCenter";

import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { ArrowRight, Download, LoaderCircle, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildPromptSuggestions, tokenize } from "@/lib/native/onpage-analysis";
import { downloadWorkspaceBackup, importWorkspaceBackup } from "@/lib/storage/workspace-backup";
import { useActiveProjectId } from "@/lib/storage/use-active-project";
import { workspaceDb, type AiPrompt, type SavedKeyword, type SiteAudit, type WorkspaceReport } from "@/lib/storage/workspace-db";
import { getMetaDescPixelStatus, getTitlePixelStatus } from "@/engine/pixelCalculator";
import { graphemeSegments } from "@/engine/bengali-widths";

export type WorkspaceModule =
  | "dashboard" | "keyword-research" | "domain-overview" | "backlinks"
  | "prompt-research" | "prompt-explorer" | "prompt-tracking" | "gsc-insights"
  | "local-seo" | "saved-keywords" | "site-audit"
  | "reports" | "context" | "agent-setup";

type NativeAnalysisData = {
  url?: string;
  page?: {
    title?: string | null; metaDescription?: string | null; language?: string | null;
    headings?: Array<{ level: number; text: string }>;
    wordCount?: number; internalLinkCount?: number; externalLinkCount?: number;
    internalLinksSample?: string[]; externalHosts?: Array<{ host: string; count: number }>;
    schemaTypes?: string[]; phones?: string[]; emails?: string[];
    hasStreetAddress?: boolean; hasGeo?: boolean;
    topTerms?: Array<{ term: string; count: number }>;
  };
  promptCoverage?: {
    score: number; termCoverage: number; matchedTerms: string[]; missingTerms: string[];
    headingMatches: string[]; hasFaqSchema: boolean; hasQuestionHeadings: boolean;
    recommendations: string[]; brandMentioned: boolean; domainCited: boolean;
  };
};

const TITLES: Record<WorkspaceModule, { title: string; description: string }> = {
  dashboard: { title: "Project dashboard", description: "A private overview of the active browser project." },
  "keyword-research": { title: "Keyword Research", description: "Discover keyword opportunities from live on-page content. No API key required." },
  "domain-overview": { title: "Domain Overview", description: "Live homepage signals — metadata, headings, links, entities and schema. No API key required." },
  backlinks: { title: "Link Graph", description: "Internal and external links found on the live homepage crawl. External backlink indexes require a provider and are not used." },
  "prompt-research": { title: "Prompt Research", description: "Draft search prompts from a topic and your page entities with deterministic templates. No LLM key." },
  "prompt-explorer": { title: "Prompt Explorer", description: "Score how well a live page covers a customer prompt with deterministic on-page evidence analysis. No LLM is called." },
  "prompt-tracking": { title: "Prompt Tracking", description: "Keep prompt coverage runs and evidence in this browser project." },
  "gsc-insights": { title: "Search Console (CSV)", description: "Work from an official Search Console CSV export, imported locally. No OAuth connection." },
  "local-seo": { title: "Local SEO", description: "Extract local business signals (structured data, phone, email, address) from a live page. No maps provider required." },
  "saved-keywords": { title: "Saved Keywords", description: "Organize the active project’s keyword list and analyze terms against live pages." },
  "site-audit": { title: "Site Audit", description: "Run SEO-Studio’s existing crawler and save its results to this browser project." },
  reports: { title: "Reports", description: "Build a report from saved project data and export it from this browser." },
  context: { title: "Project Context", description: "Keep goals, competitors, priority pages, page locks, and recent changes with this project." },
  "agent-setup": { title: "Agent Setup", description: "Configure a local MCP client to work with SEO-Studio project context." },
};

const cardClass = "rounded-xl border border-border bg-surface p-5 md:p-6";
const fieldClass = "h-10 w-full rounded-md border border-border bg-canvas px-3 text-sm text-text outline-none focus:border-brand";
const MARKET_OPTIONS = [
  { code: "BD", name: "Bangladesh", locationCode: 2050, languages: [{ code: "bn", name: "Bengali" }, { code: "en", name: "English" }] },
  { code: "US", name: "United States", locationCode: 2840, languages: [{ code: "en", name: "English" }, { code: "es", name: "Spanish" }] },
  { code: "IN", name: "India", locationCode: 2356, languages: [{ code: "en", name: "English" }, { code: "hi", name: "Hindi" }] },
  { code: "GB", name: "United Kingdom", locationCode: 2826, languages: [{ code: "en", name: "English" }] },
  { code: "CA", name: "Canada", locationCode: 2124, languages: [{ code: "en", name: "English" }, { code: "fr", name: "French" }] },
  { code: "AU", name: "Australia", locationCode: 2036, languages: [{ code: "en", name: "English" }] },
] as const;

function safeRows(value: unknown): Array<Record<string, unknown>> {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)));
  const object = value as Record<string, unknown>;
  for (const key of ["items", "rows", "organic", "results"]) {
    if (Array.isArray(object[key])) return safeRows(object[key]);
  }
  if (Array.isArray(object.tasks)) {
    for (const task of object.tasks) {
      const rows = safeRows(task);
      if (rows.length) return rows;
    }
  }
  if (Array.isArray(object.result)) {
    for (const result of object.result) {
      const rows = safeRows(result);
      if (rows.length) return rows;
    }
  }
  return [];
}


function getDate(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

function downloadText(name: string, body: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function reportRows(data: Record<string, unknown>, key: string): Array<Record<string, unknown>> {
  const value = data[key];
  return Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object" && !Array.isArray(row))) : [];
}

function buildStandaloneReport(title: string, data: Record<string, unknown>): string {
  const summary = data.executiveSummary && typeof data.executiveSummary === "object" ? data.executiveSummary as Record<string, unknown> : {};
  const topKeywords = reportRows(data, "topKeywords");
  const maxVolume = Math.max(1, ...topKeywords.map((row) => Number(row.volume) || 0));
  const barWidth = 640 / Math.max(1, topKeywords.length);
  const chart = topKeywords.map((row, index) => {
    const volume = Number(row.volume) || 0;
    const height = Math.max(2, (volume / maxVolume) * 150);
    const x = index * barWidth + 5;
    const y = 170 - height;
    return `<g><title>${escapeHtml(String(row.keyword ?? "Keyword"))}: ${volume.toLocaleString()}</title><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2, barWidth - 10).toFixed(1)}" height="${height.toFixed(1)}" rx="3" fill="#4f46e5"/><text x="${(x + Math.max(2, barWidth - 10) / 2).toFixed(1)}" y="192" text-anchor="middle">${index + 1}</text></g>`;
  }).join("");
  const keywordRows = topKeywords.map((row) => `<tr><td>${escapeHtml(String(row.keyword ?? "—"))}</td><td>${escapeHtml(String(row.volume ?? "—"))}</td><td>${escapeHtml(String(row.difficulty ?? "—"))}</td><td>${escapeHtml(String(row.intent ?? "—"))}</td></tr>`).join("");
  const ranks = reportRows(data, "rankTracking");
  const rankRows = ranks.map((row) => `<tr><td>${escapeHtml(String(row.keyword ?? "—"))}</td><td>${escapeHtml(String(row.device ?? "—"))}</td><td>${escapeHtml(row.position == null ? "Unavailable" : String(row.position))}</td><td>${escapeHtml(String(row.checkedAt ?? "—"))}</td></tr>`).join("");
  const auditIssues = reportRows(data, "auditIssues");
  const issueRows = auditIssues.map((row) => `<tr><td>${escapeHtml(String(row.title ?? row.issue ?? "Finding"))}</td><td>${escapeHtml(String(row.severity ?? "—"))}</td><td>${escapeHtml(String(row.url ?? "—"))}</td></tr>`).join("");
  const json = escapeHtml(JSON.stringify(data, null, 2));
  const metricCards = Object.entries(summary).map(([key, value]) => `<article><small>${escapeHtml(key.replaceAll(/([A-Z])/g, " $1"))}</small><strong>${escapeHtml(String(value ?? "Unavailable"))}</strong></article>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font:15px system-ui,sans-serif;max-width:1100px;margin:32px auto;padding:0 22px;color:#182033}h1,h2{letter-spacing:-.02em}h2{margin-top:34px}.muted,small{color:#647089}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.cards article{border:1px solid #dde2ea;border-radius:12px;padding:14px}.cards strong{display:block;font-size:24px;margin-top:8px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px;border-bottom:1px solid #e5e8ef}input{padding:9px;border:1px solid #cbd2df;border-radius:7px;width:min(100%,420px)}svg{width:100%;height:auto;max-height:220px}svg text{font:11px system-ui,sans-serif;fill:#59647b}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6fa;padding:16px;border-radius:10px}@media print{input{display:none}body{margin:0}}</style></head><body><h1>${escapeHtml(title)}</h1><p class="muted">Generated ${escapeHtml(String(data.generatedAt ?? ""))} · Local project data</p><h2>Executive summary</h2><div class="cards">${metricCards}</div><h2>Saved keyword opportunities</h2><p class="muted">Relative search volume for the top saved terms.</p><svg viewBox="0 0 640 215" role="img" aria-label="Relative search volume bar chart">${chart}<text x="8" y="210">Top ${topKeywords.length} saved keywords by volume; bars are ordered highest first.</text></svg><label for="keyword-filter">Filter keyword table</label><br><input id="keyword-filter" type="search" placeholder="Type to filter keyword rows"><table id="keyword-table"><thead><tr><th>Keyword</th><th>Volume</th><th>Difficulty</th><th>Intent</th></tr></thead><tbody>${keywordRows || "<tr><td colspan=\"4\">No saved keyword metrics.</td></tr>"}</tbody></table><h2>Rank tracking</h2><table><thead><tr><th>Keyword</th><th>Device</th><th>Latest position</th><th>Checked</th></tr></thead><tbody>${rankRows || "<tr><td colspan=\"4\">No rank checks saved.</td></tr>"}</tbody></table><h2>Audit findings</h2><table><thead><tr><th>Finding</th><th>Severity</th><th>URL</th></tr></thead><tbody>${issueRows || "<tr><td colspan=\"3\">No audit findings saved.</td></tr>"}</tbody></table><details><summary>Full report data (JSON)</summary><pre>${json}</pre></details><script>document.getElementById('keyword-filter').addEventListener('input',function(){var q=this.value.toLowerCase();document.querySelectorAll('#keyword-table tbody tr').forEach(function(row){row.hidden=!row.textContent.toLowerCase().includes(q)})})</script></body></html>`;
}

function normalizeDomainTarget(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  try { return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase(); }
  catch { return raw.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].toLowerCase(); }
}



function MarketControls({ countryCode, languageCode, locationName, onCountryChange, onLanguageChange, onLocationChange }: {
  countryCode: string; languageCode: string; locationName: string;
  onCountryChange: (value: string) => void; onLanguageChange: (value: string) => void; onLocationChange: (value: string) => void;
}) {
  const market = MARKET_OPTIONS.find((item) => item.code === countryCode) ?? MARKET_OPTIONS[1];
  return <div className="grid gap-3 sm:grid-cols-3">
    <label className="space-y-1 text-xs font-medium text-text-muted">Country<select className={fieldClass} value={market.code} onChange={(event) => onCountryChange(event.target.value)}>{MARKET_OPTIONS.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
    <label className="space-y-1 text-xs font-medium text-text-muted">Language<select className={fieldClass} value={languageCode} onChange={(event) => onLanguageChange(event.target.value)}>{market.languages.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
    <label className="space-y-1 text-xs font-medium text-text-muted">Optional city or location<input className={fieldClass} value={locationName} onChange={(event) => onLocationChange(event.target.value)} placeholder="e.g. Dhaka, Bangladesh" /></label>
  </div>;
}

function NativeDomainResults({ data }: { data: unknown }) {
  const page = (data as NativeAnalysisData | null)?.page;
  if (!page) return null;
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Live homepage signals</h2>
    <p className="text-xs text-text-muted">Measured from the page itself by the built-in crawler — no provider metrics are estimated.</p>
    <div className="grid gap-3 sm:grid-cols-4"><Metric label="Words" value={page.wordCount ?? "—"} /><Metric label="Internal links" value={page.internalLinkCount ?? "—"} /><Metric label="External links" value={page.externalLinkCount ?? "—"} /><Metric label="Language" value={page.language ?? "—"} /></div>
    <div>
      <h3 className="mb-1 font-medium text-text">{page.title || "No title"}</h3>
      <p className="text-sm text-text-muted">{page.metaDescription || "No meta description found."}</p>
      <p className="mt-1 text-xs text-text-muted">Title {getTitlePixelStatus(page.title).pixelWidth}px ({getTitlePixelStatus(page.title).status}) · Meta {getMetaDescPixelStatus(page.metaDescription).pixelWidth}px ({getMetaDescPixelStatus(page.metaDescription).status})</p>
    </div>
    {(page.headings?.length ?? 0) > 0 && <div><h3 className="mb-2 font-medium text-text">Headings</h3><ul className="space-y-1 text-sm text-text-muted">{page.headings!.slice(0, 20).map((heading, index) => <li key={index} className="break-words"><span className="mr-2 font-semibold text-brand">H{heading.level}</span>{heading.text}</li>)}</ul></div>}
    {(page.topTerms?.length ?? 0) > 0 && <div><h3 className="mb-2 font-medium text-text">Top terms on page</h3><div className="flex flex-wrap gap-1.5">{page.topTerms!.map((entry) => <span key={entry.term} className="rounded-full bg-canvas px-2 py-1 text-xs text-text">{entry.term} <span className="text-text-muted">×{entry.count}</span></span>)}</div></div>}
    {(page.schemaTypes?.length ?? 0) > 0 && <div><h3 className="mb-2 font-medium text-text">Structured data types</h3><div className="flex flex-wrap gap-1.5">{page.schemaTypes!.map((entry) => <span key={entry} className="rounded-full bg-brand/10 px-2 py-1 text-xs text-brand">{entry}</span>)}</div></div>}
  </section>;
}

function NativeLinkResults({ data }: { data: unknown }) {
  const page = (data as NativeAnalysisData | null)?.page;
  if (!page) return <section className={cardClass}><p className="text-sm text-text-muted">Analyze a domain to map the links found on its homepage. For a full-site link graph, run Site Audit.</p></section>;
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Link graph · homepage crawl</h2>
    <p className="text-xs text-text-muted">Links actually present on the crawled homepage. External backlink indexes require a provider and are not used.</p>
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Internal links" value={page.internalLinkCount ?? "—"} /><Metric label="External links" value={page.externalLinkCount ?? "—"} /><Metric label="External hosts" value={page.externalHosts?.length ?? 0} /></div>
    {(page.externalHosts?.length ?? 0) > 0 && <div><h3 className="mb-2 font-medium text-text">External hosts linked from homepage</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Host</th><th className="px-2 py-2">Links</th></tr></thead><tbody>{page.externalHosts!.map((entry) => <tr key={entry.host} className="border-b border-border/70"><td className="px-2 py-2 text-text">{entry.host}</td><td className="px-2 py-2 text-text-muted">{entry.count}</td></tr>)}</tbody></table></div></div>}
    {(page.internalLinksSample?.length ?? 0) > 0 && <div><h3 className="mb-2 font-medium text-text">Internal links (sample)</h3><ul className="space-y-1 text-sm text-text-muted">{page.internalLinksSample!.slice(0, 30).map((link) => <li key={link} className="break-all">{link}</li>)}</ul></div>}
  </section>;
}

function NativeLocalResults({ data }: { data: unknown }) {
  const page = (data as NativeAnalysisData | null)?.page;
  if (!page) return null;
  const checks: Array<[string, boolean]> = [
    ["Structured data present", (page.schemaTypes?.length ?? 0) > 0],
    ["Phone link (tap-to-call)", (page.phones?.length ?? 0) > 0],
    ["Email link", (page.emails?.length ?? 0) > 0],
    ["Street address marked up", Boolean(page.hasStreetAddress)],
    ["Geo coordinates marked up", Boolean(page.hasGeo)],
  ];
  return <section className={`${cardClass} space-y-4`}>
    <h2 className="text-lg font-semibold text-text">Local business signals on page</h2>
    <p className="text-xs text-text-muted">Extracted from the live page markup. Map-pin rankings need a provider and are not estimated.</p>
    <ul className="space-y-1.5 text-sm">{checks.map(([label, present]) => <li key={label} className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-xs ${present ? "bg-brand/10 text-brand" : "bg-canvas text-text-muted"}`}>{present ? "Present" : "Missing"}</span><span className="text-text">{label}</span></li>)}</ul>
    {(page.schemaTypes?.length ?? 0) > 0 && <p className="text-sm text-text-muted">Schema types: {page.schemaTypes!.join(", ")}</p>}
    {(page.phones?.length ?? 0) > 0 && <p className="text-sm text-text-muted">Phone: {page.phones!.join(", ")}</p>}
    {(page.emails?.length ?? 0) > 0 && <p className="text-sm text-text-muted">Email: {page.emails!.join(", ")}</p>}
  </section>;
}

function PromptTrackingContent({ prompts, runs, domain, competitors }: {
  prompts: AiPrompt[]; runs: Array<{ id?: string; promptId?: string; prompt: string; brandMentioned: boolean; citations: string[]; runAt: string; models: string[]; results?: Array<Record<string, unknown>> }>; domain: string; competitors: string[];
}) {
  const hostOf = (value: string) => normalizeDomainTarget(value);
  const ownHost = hostOf(domain);
  const competitorHosts = [...new Set(competitors.map(hostOf).filter((host) => host && host !== ownHost))];
  const mentionRate = runs.length ? Math.round(runs.filter((row) => row.brandMentioned).length / runs.length * 100) : 0;
  const citationCounts = new Map<string, number>([[ownHost || "Your domain", 0], ...competitorHosts.map((host) => [host, 0] as [string, number])]);
  let matchedCitations = 0;
  for (const run of runs) for (const citation of run.citations) {
    const host = hostOf(citation);
    const entity = [ownHost, ...competitorHosts].find((candidate) => candidate && (host === candidate || host.endsWith(`.${candidate}`)));
    if (!entity) continue;
    citationCounts.set(entity, (citationCounts.get(entity) ?? 0) + 1);
    matchedCitations++;
  }
  const grouped = new Map<string, typeof runs>();
  for (const run of [...runs].sort((a,b) => Date.parse(a.runAt) - Date.parse(b.runAt))) grouped.set(run.prompt, [...(grouped.get(run.prompt) ?? []), run]);
  const coverageOf = (run: typeof runs[number]) => {
    const first = run.results?.[0];
    return first && typeof first.score === "number" ? `${Math.round(first.score as number)}/100` : null;
  };
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Tracked prompts</h2>
    {prompts.length === 0 ? <p className="text-sm text-text-muted">No prompts saved yet. Use Prompt Research or run a prompt in Prompt Explorer to begin tracking.</p> : <div className="space-y-2">{prompts.map((prompt) => {
      const latest = [...runs].sort((a, b) => Date.parse(b.runAt) - Date.parse(a.runAt)).find((row) => row.promptId === prompt.id || row.prompt === prompt.prompt);
      const coverage = latest ? coverageOf(latest) : null;
      return <div key={prompt.id} className="space-y-2 rounded-md bg-canvas p-3"><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-text">{prompt.prompt}</span><div className="flex flex-wrap items-center gap-3"><Link className="shrink-0 text-sm text-brand hover:underline" href={`/ai-visibility/prompt-explorer?prompt=${encodeURIComponent(prompt.prompt)}`}>Analyze coverage</Link></div></div><p className="text-xs text-text-muted">{latest ? `Latest native coverage check: ${coverage ?? "scored"} · ${new Date(latest.runAt).toLocaleString()} · on-page evidence (no LLM)` : "No coverage check saved yet. Run Prompt Explorer to score this prompt against your live page."}</p></div>;
    })}</div>}
    <div className="grid gap-3 sm:grid-cols-2"><Metric label="Runs with brand present" value={runs.length ? `${mentionRate}% · ${runs.filter((row) => row.brandMentioned).length}/${runs.length} runs` : "Unavailable"} /><Metric label="Evidence pages matching tracked domains" value={matchedCitations || "Unavailable"} /></div>
    <div><h3 className="mb-2 font-medium text-text">Evidence share by domain</h3>{citationCounts.size <= 1 && !ownHost ? <p className="text-sm text-text-muted">Set a project domain and competitor domains in Project Context for a local evidence comparison.</p> : <div className="space-y-2">{[...citationCounts.entries()].map(([host,count]) => { const percent = matchedCitations ? Math.round(count / matchedCitations * 100) : 0; return <div key={host} className="grid grid-cols-[minmax(0,180px)_1fr_54px] items-center gap-3 text-sm"><span className="truncate text-text" title={host}>{host}</span><div className="h-2 rounded-full bg-canvas"><div className="h-2 rounded-full bg-brand" style={{ width: `${percent}%` }} /></div><span className="right-0 text-right text-text-muted">{percent}%</span></div>; })}</div>}</div>
    <div><h3 className="mb-2 font-medium text-text">Prompt-by-prompt history and evidence changes</h3>{grouped.size === 0 ? <p className="text-sm text-text-muted">Saved prompts will appear here after their first run.</p> : <div className="space-y-3">{[...grouped.entries()].map(([prompt,history]) => { const latest = history.at(-1)!; const previous = history.at(-2); const latestSet = new Set(latest.citations); const previousSet = new Set(previous?.citations ?? []); const added = [...latestSet].filter((url) => !previousSet.has(url)); const removed = [...previousSet].filter((url) => !latestSet.has(url)); return <article key={prompt} className="rounded-md bg-canvas p-3"><p className="font-medium text-text">{prompt}</p><p className="mt-1 text-xs text-text-muted">{history.length} run(s) · latest {new Date(latest.runAt).toLocaleString()} · {latest.brandMentioned ? "brand present" : "no brand present"} · {latest.models.join(", ")}</p><p className="mt-1 text-xs text-text-muted">{previous ? `Evidence changes: +${added.length} / −${removed.length}` : `Initial evidence set: ${latest.citations.length}`}</p>{(added.length > 0 || removed.length > 0) && <p className="mt-1 break-all text-xs text-text-muted">{[...added.map((url) => `+ ${url}`), ...removed.map((url) => `− ${url}`)].join(" · ")}</p>}</article>; })}</div>}</div>
  </section>;
}


function NativePromptResults({ data }: { data: unknown }) {
  const result = data as NativeAnalysisData | null;
  const coverage = result?.promptCoverage;
  if (!coverage) return null;
  return <section className={`${cardClass} space-y-4`}>
    <h2 className="text-lg font-semibold text-text">On-page prompt coverage · {coverage.score}/100</h2>
    <p className="text-xs text-text-muted">Deterministic evidence analysis of the live page — no LLM was called and no answer was generated.</p>
    <div className="grid gap-3 sm:grid-cols-4"><Metric label="Term coverage" value={`${Math.round(coverage.termCoverage * 100)}%`} /><Metric label="Heading matches" value={coverage.headingMatches.length} /><Metric label="FAQ schema" value={coverage.hasFaqSchema ? "Present" : "Missing"} /><Metric label="Question headings" value={coverage.hasQuestionHeadings ? "Present" : "Missing"} /></div>
    {coverage.matchedTerms.length > 0 && <div><h3 className="mb-2 font-medium text-text">Matched terms</h3><div className="flex flex-wrap gap-1.5">{coverage.matchedTerms.map((term) => <span key={term} className="rounded-full bg-brand/10 px-2 py-1 text-xs text-brand">{term}</span>)}</div></div>}
    {coverage.missingTerms.length > 0 && <div><h3 className="mb-2 font-medium text-text">Missing terms</h3><div className="flex flex-wrap gap-1.5">{coverage.missingTerms.map((term) => <span key={term} className="rounded-full bg-canvas px-2 py-1 text-xs text-text-muted">{term}</span>)}</div></div>}
    {coverage.headingMatches.length > 0 && <div><h3 className="mb-2 font-medium text-text">Matching headings</h3><ul className="space-y-1 text-sm text-text-muted">{coverage.headingMatches.map((heading) => <li key={heading} className="break-words">{heading}</li>)}</ul></div>}
    {coverage.recommendations.length > 0 && <div><h3 className="mb-2 font-medium text-text">Next fixes</h3><ul className="list-disc space-y-1 pl-5 text-sm text-text-muted">{coverage.recommendations.map((entry) => <li key={entry}>{entry}</li>)}</ul></div>}
    {result?.url && <p className="break-all text-xs text-text-muted">Evidence page: {result.url}</p>}
  </section>;
}

function SiteAuditResults({ audit }: { audit?: SiteAudit }) {
  if (!audit) return <section className={cardClass}><p className="text-sm text-text-muted">Run an audit to crawl same-site links, inspect each page, and save the findings locally.</p></section>;
  const summary = audit.summary ?? {};
  const primaryReport = summary.primaryReport && typeof summary.primaryReport === "object" ? summary.primaryReport as Record<string, unknown> : {};
  const provenance = primaryReport.dataProvenance && typeof primaryReport.dataProvenance === "object" ? primaryReport.dataProvenance as Record<string, unknown> : {};
  const measured = Array.isArray(provenance.measured) ? provenance.measured.length : 0;
  const estimated = Array.isArray(provenance.estimated) ? provenance.estimated.length : 0;
  const unavailable = Array.isArray(provenance.unavailable) ? provenance.unavailable.length : 0;
  return <section className={`${cardClass} space-y-5`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-text">Site audit results</h2><p className="mt-1 break-all text-sm text-text-muted">{audit.seedUrl} · {new Date(audit.createdAt).toLocaleString()}</p></div><Metric label="Average audit health" value={audit.score ?? "Unavailable"} /></div>
    <div className="grid gap-3 sm:grid-cols-4"><Metric label="Pages audited" value={audit.pages.length} /><Metric label="Actionable findings" value={audit.issues.length} /><Metric label="Measured sections" value={measured || "Unavailable"} /><Metric label="Estimated / unavailable" value={`${estimated} / ${unavailable}`} /></div>
    {Array.isArray(audit.summary?.discoveryWarnings) && audit.summary.discoveryWarnings.length > 0 && <p className="rounded-md bg-amber-500/10 p-3 text-sm text-amber-800">{(audit.summary.discoveryWarnings as string[]).join(" · ")}</p>}
    {audit.failedUrls?.length ? <details className="rounded-md bg-canvas p-3"><summary className="cursor-pointer text-sm font-medium text-text">{audit.failedUrls.length} page(s) could not be audited</summary><ul className="mt-2 space-y-1 text-xs text-text-muted">{audit.failedUrls.map((item) => <li key={item.url} className="break-all">{item.url} — {item.error}</li>)}</ul></details> : null}
    <div><h3 className="mb-2 font-medium text-text">Page inspector · pixel and grapheme checks</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{["URL","Status","Score","Title","Title px / graphemes","Meta description px / graphemes","Words","H1s","Language","Canonical"].map((label) => <th key={label} className="px-2 py-2">{label}</th>)}</tr></thead><tbody>{audit.pages.map((raw,index) => { const page = raw as Record<string, unknown>; return <tr key={`${String(page.url)}-${index}`} className="border-b border-border/70"><td className="max-w-sm break-all px-2 py-2 text-text">{String(page.url ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.statusCode ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.score ?? "—")}</td><td className="max-w-xs px-2 py-2 text-text">{String(page.title ?? "No title")}</td><td className="px-2 py-2 text-text-muted">{String(page.titlePixelWidth ?? "—")} px · {String(page.titleGraphemes ?? "—")} graphemes · {String(page.titlePixelStatus ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.metaDescriptionPixelWidth ?? "—")} px · {String(page.metaDescriptionGraphemes ?? "—")} graphemes · {String(page.metaDescriptionPixelStatus ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.wordCount ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.h1Count ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(page.primaryLanguage ?? "—")}</td><td className="max-w-xs break-all px-2 py-2 text-text-muted">{String(page.canonicalUrl ?? "—")}</td></tr>; })}</tbody></table></div><p className="mt-2 text-xs text-text-muted">Grapheme counts treat combined Unicode characters, including Bengali conjuncts, as one displayed character. Pixel widths use SEO-Studio’s multilingual SERP width estimator.</p></div>
    <div><h3 className="mb-2 font-medium text-text">Prioritized fixes</h3>{audit.issues.length ? <div className="space-y-2">{audit.issues.slice(0, 100).map((issue,index) => <article key={`${String(issue.url)}-${String(issue.id ?? index)}`} className="rounded-md bg-canvas p-3"><div className="flex flex-wrap items-center gap-2"><span className="rounded bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand">{String(issue.priority ?? "P3")}</span><span className="font-medium text-text">{String(issue.title ?? "Audit finding")}</span><span className="text-xs text-text-muted">{String(issue.category ?? "")} · {String(issue.effort ?? "")} effort</span></div><p className="mt-1 break-all text-xs text-text-muted">{String(issue.url ?? "")}</p><p className="mt-2 text-sm text-text-muted">{String(issue.description ?? issue.impact ?? "")}</p>{Boolean(issue.remediationGuide) && <details className="mt-2"><summary className="cursor-pointer text-xs text-brand">How to fix</summary><p className="mt-1 text-sm text-text-muted">{String(issue.remediationGuide)}</p></details>}</article>)}</div> : <p className="text-sm text-text-muted">No action items were returned for these pages.</p>}</div>
  </section>;
}


function Metric({ label, value }: { label: string; value: unknown }) {
  return <article className="rounded-lg border border-border bg-canvas p-3"><p className="text-xs text-text-muted">{label}</p><p className="mt-1 text-xl font-semibold text-text">{typeof value === "number" ? value.toLocaleString() : String(value)}</p></article>;
}

function exportReport(report: WorkspaceReport, format: "html" | "json" | "markdown" | "csv" | "pdf") {
  const json = JSON.stringify(report.jsonData, null, 2);
  const html = report.htmlContent || `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>body{font:15px system-ui;max-width:900px;margin:40px auto;padding:0 24px;color:#222}pre{white-space:pre-wrap;background:#f5f5f5;padding:18px;border-radius:8px}</style></head><body><h1>${escapeHtml(report.title)}</h1><p>Generated ${escapeHtml(report.createdAt)}</p><pre>${escapeHtml(json)}</pre></body></html>`;
  if (format === "pdf") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) throw new Error("Allow this site to open a print window, then try again.");
    printWindow.document.open(); printWindow.document.write(html); printWindow.document.close();
    printWindow.onload = () => printWindow.print();
    return;
  }
  if (format === "html") return downloadText("seo-report.html", html, "text/html");
  if (format === "json") return downloadText("seo-report.json", json, "application/json");
  if (format === "markdown") return downloadText("seo-report.md", `# ${report.title}\n\nGenerated ${report.createdAt}\n\n\`\`\`json\n${json}\n\`\`\``);
  const csv = ["field,value", ...Object.entries(report.jsonData).map(([key, value]) => `"${key.replaceAll('"','""')}","${JSON.stringify(value).replaceAll('"','""')}"`)].join("\n");
  return downloadText("seo-report.csv", csv, "text/csv");
}

export function WorkspaceFeatureClient({ module }: { module: WorkspaceModule }) {
  const projectId = useActiveProjectId();
  const project = useLiveQuery(() => projectId ? workspaceDb.projects.get(projectId) : undefined, [projectId]);
  const keywords = useLiveQuery(() => projectId ? workspaceDb.savedKeywords.where("projectId").equals(projectId).sortBy("updatedAt") : [], [projectId], []);
  const prompts = useLiveQuery(() => projectId ? workspaceDb.aiPrompts.where("projectId").equals(projectId).sortBy("createdAt") : [], [projectId], []);
  const runs = useLiveQuery(() => projectId ? workspaceDb.aiVisibilityRuns.where("projectId").equals(projectId).reverse().sortBy("runAt") : [], [projectId], []);
  const audits = useLiveQuery(() => projectId ? workspaceDb.siteAudits.where("projectId").equals(projectId).reverse().sortBy("createdAt") : [], [projectId], []);
  const gsc = useLiveQuery(() => projectId ? workspaceDb.gscSnapshots.where("projectId").equals(projectId).reverse().sortBy("checkedAt") : [], [projectId], []);
  const reports = useLiveQuery(() => projectId ? workspaceDb.reports.where("projectId").equals(projectId).reverse().sortBy("createdAt") : [], [projectId], []);
  const backlinks = useLiveQuery(() => projectId ? workspaceDb.backlinkSnapshots.where("projectId").equals(projectId).reverse().sortBy("checkedAt") : [], [projectId], []);
  const rankTrackers = useLiveQuery(() => projectId ? workspaceDb.rankTrackers.where("projectId").equals(projectId).sortBy("keyword") : [], [projectId], []);
  const rankHistory = useLiveQuery(() => projectId ? workspaceDb.rankHistory.where("projectId").equals(projectId).reverse().sortBy("checkedAt") : [], [projectId], []);
  const localGrids = useLiveQuery(() => projectId ? workspaceDb.localGrids.where("projectId").equals(projectId).reverse().sortBy("checkedAt") : [], [projectId], []);
  const projectContext = useLiveQuery(() => projectId ? workspaceDb.projectContext.get(projectId) : undefined, [projectId]);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [output, setOutput] = React.useState<unknown>(null);
  const [input, setInput] = React.useState("");
  const [keywordTagsInput, setKeywordTagsInput] = React.useState("");
  const [secondInput, setSecondInput] = React.useState("");
  const [countryCode, setCountryCode] = React.useState("US");
  const [languageCode, setLanguageCode] = React.useState("en");
  const [locationName, setLocationName] = React.useState("");
  const [context, setContext] = React.useState({ primaryDomain: "", businessOverview: "", currentGoal: "", competitorsText: "", targetPagesText: "", lockedPagesText: "", changeLogsText: "" });
  const [auditQueueInput, setAuditQueueInput] = React.useState("");
  const [auditPageLimit, setAuditPageLimit] = React.useState<5 | 10 | 25>(5);
  const meta = TITLES[module];
  const recentGscQueries = gsc.filter((snapshot) => snapshot.dimensions.includes("query")).flatMap((snapshot) => snapshot.rows.map((row) => ({ query: row.keys[0] ?? "", impressions: row.impressions, clicks: row.clicks }))).filter((row) => row.query).slice(0, 10);

  React.useEffect(() => {
    if (!projectId) return;
    void workspaceDb.projectContext.get(projectId).then((saved) => {
      if (!saved) return;
      setContext({
        primaryDomain: saved.primaryDomain,
        businessOverview: saved.businessOverview,
        currentGoal: saved.currentGoal,
        competitorsText: saved.competitors.join("\n"),
        targetPagesText: saved.targetPages.join("\n"),
        lockedPagesText: saved.lockedPages.join("\n"),
        changeLogsText: saved.changeLogs.map((item) => `${item.changedAt.slice(0, 10)} | ${item.url} | ${item.summary}${item.lockedUntil ? ` | locked until ${item.lockedUntil}` : ""}`).join("\n"),
      });
    });
  }, [projectId]);

  const projectKey = project?.id;
  const projectCountryCode = project?.countryCode;
  const projectLanguageCode = project?.languageCode;
  const previousProjectKey = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!projectKey) return;
    setCountryCode(projectCountryCode || "US");
    setLanguageCode(projectLanguageCode || "en");
    if (previousProjectKey.current !== projectKey) setLocationName("");
    previousProjectKey.current = projectKey;
  }, [projectKey, projectCountryCode, projectLanguageCode]);

  const selectedMarket = MARKET_OPTIONS.find((market) => market.code === countryCode) ?? MARKET_OPTIONS[1];
  const setProjectCountry = (nextCountry: string) => {
    const market = MARKET_OPTIONS.find((option) => option.code === nextCountry) ?? MARKET_OPTIONS[1];
    const nextLanguage = market.languages.some((language) => language.code === languageCode) ? languageCode : market.languages[0].code;
    setCountryCode(market.code);
    setLanguageCode(nextLanguage);
    if (projectId) {
      void (async () => {
        const updatedAt = new Date().toISOString();
        await workspaceDb.projects.update(projectId, { countryCode: market.code, languageCode: nextLanguage, updatedAt });
        const saved = await workspaceDb.projectContext.get(projectId);
        if (saved) await workspaceDb.projectContext.put({ ...saved, targetCountries: [market.code], targetLanguages: [nextLanguage], updatedAt });
      })();
    }
  };
  const setProjectLanguage = (nextLanguage: string) => {
    setLanguageCode(nextLanguage);
    if (projectId) {
      void (async () => {
        const updatedAt = new Date().toISOString();
        await workspaceDb.projects.update(projectId, { languageCode: nextLanguage, updatedAt });
        const saved = await workspaceDb.projectContext.get(projectId);
        if (saved) await workspaceDb.projectContext.put({ ...saved, targetLanguages: [nextLanguage], updatedAt });
      })();
    }
  };
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (module === "prompt-explorer") {
      const prompt = params.get("prompt");
      if (prompt) setInput(prompt);
    }
    if (module === "keyword-research") {
      const seed = params.get("seed");
      if (seed) setInput(seed);
    }
  }, [module]);

  const show = (value: unknown) => setOutput(value);
  const nativeAnalyze = async (target: string, prompt?: string) => {
    const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    const response = await fetch("/api/native-analyze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url, ...(prompt ? { prompt } : {}),
        brandName: project?.name && project.name.toLowerCase() !== "default" ? project.name : undefined,
        domain: projectContext?.primaryDomain || project?.domain || undefined,
      }),
      cache: "no-store",
    });
    const body = await response.json() as { page?: unknown; promptCoverage?: unknown; url?: string; error?: string };
    if (!response.ok) throw new Error(body.error || "Native page analysis failed.");
    return body;
  };
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setMessage(""); setOutput(null);
    try { const result = await action(); show(result); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The request failed."); }
    finally { setBusy(false); }
  };

  const addKeyword = async (keyword: string, metadata: Partial<SavedKeyword> = {}) => {
    if (!projectId || !keyword.trim()) return;
    const existing = await workspaceDb.savedKeywords.where("projectId").equals(projectId).filter((row) => row.keyword.toLowerCase() === keyword.trim().toLowerCase()).first();
    const record: SavedKeyword = {
      id: existing?.id ?? crypto.randomUUID(), projectId, keyword: keyword.trim(),
      volume: metadata.volume, difficulty: metadata.difficulty, intent: metadata.intent, cpc: metadata.cpc,
      monthlyTrends: metadata.monthlyTrends, tags: metadata.tags ?? [], updatedAt: new Date().toISOString(),
    };
    await workspaceDb.savedKeywords.put(record);
  };

  const savePrompt = async (prompt: string) => {
    if (!projectId || !prompt.trim()) return;
    const row: AiPrompt = { id: crypto.randomUUID(), projectId, prompt: prompt.trim(), tags: [], createdAt: new Date().toISOString() };
    await workspaceDb.aiPrompts.add(row);
  };

  const executeModule = async () => {
    if (!projectId) throw new Error("Your local project is still loading.");
    if (module === "keyword-research") {
      const seed = input.trim();
      const seedLooksUrl = /^https?:\/\//i.test(seed) || /^[^\s/]+\.[^\s/]+/.test(seed);
      const targetRaw = seedLooksUrl ? seed : (project?.domain || "");
      if (!targetRaw) throw new Error("Enter a domain to analyze, or a seed keyword plus a project domain in Context.");
      const targetUrl = /^https?:\/\//i.test(targetRaw) ? targetRaw : `https://${targetRaw}`;
      const response = await fetch("/api/keywords/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: targetUrl, maxPages: 5 }), cache: "no-store" });
      const body = await response.json() as { candidates?: Array<{ keyword?: string; intent?: string | null; score?: number | null }>; pagesCrawled?: number; error?: string };
      if (!response.ok) throw new Error(body.error || "Keyword discovery failed.");
      let items = body.candidates ?? [];
      if (seed && !seedLooksUrl) {
        const seedTerms = tokenize(seed);
        const filtered = items.filter((candidate) => candidate.keyword && seedTerms.some((term) => candidate.keyword!.toLowerCase().includes(term)));
        if (filtered.length) items = filtered;
      }
      for (const item of items) {
        if (item.keyword) await addKeyword(item.keyword, { intent: item.intent ?? undefined, tags: ["native-discovery"] });
      }
      setMessage(`Native discovery analyzed ${body.pagesCrawled ?? 0} live page(s) and saved ${items.length} keyword(s). No search-volume estimates are made.`);
      return { candidates: items, pagesCrawled: body.pagesCrawled ?? 0 };
    }
    if (module === "domain-overview") {
      const domain = normalizeDomainTarget(input || project?.domain || "");
      if (!domain) throw new Error("Enter a domain or add one to the project first.");
      return await nativeAnalyze(domain);
    }
    if (module === "backlinks") {
      const domain = normalizeDomainTarget(input || project?.domain || "");
      if (!domain) throw new Error("Enter a domain or add one to the project first.");
      return await nativeAnalyze(domain);
    }
    if (module === "prompt-research") {
      let entities: string[] = [];
      const domain = projectContext?.primaryDomain || project?.domain || "";
      if (domain) {
        try {
          const analyzed = await nativeAnalyze(domain);
          entities = ((analyzed.page as { topTerms?: Array<{ term: string }> } | undefined)?.topTerms ?? []).slice(0, 3).map((entry) => entry.term);
        } catch { entities = []; }
      }
      const suggestions = buildPromptSuggestions(input, entities);
      if (!suggestions.length) throw new Error("Enter a topic to draft prompts for.");
      for (const prompt of suggestions) await savePrompt(prompt);
      setMessage(`Saved ${suggestions.length} deterministic prompts to this project.`);
      return { suggestions };
    }
    if (module === "prompt-explorer") {
      const promptText = input.trim();
      if (!promptText) throw new Error("Enter a customer-style prompt first.");
      const target = secondInput.trim() || projectContext?.primaryDomain || project?.domain || "";
      if (!target) throw new Error("Enter a page URL to analyze, or set the project domain in Context.");
      const analyzed = await nativeAnalyze(target, promptText);
      const coverage = analyzed.promptCoverage as Record<string, unknown> | undefined;
      await workspaceDb.aiVisibilityRuns.add({ id: crypto.randomUUID(), projectId, prompt: promptText, models: ["native-on-page-analyzer"], results: [coverage ?? {}], brandMentioned: Boolean(coverage?.brandMentioned), citations: analyzed.url ? [String(analyzed.url)] : [], dataProvenance: "measured", runAt: new Date().toISOString() });
      setMessage("Prompt coverage analyzed natively against the live page (no LLM called).");
      return analyzed;
    }
    if (module === "local-seo") {
      const target = input.trim() || project?.domain || "";
      if (!target) throw new Error("Enter your business page URL or domain.");
      setMessage("Local signals extracted from the live page (schema, phone, email, address). Map-pin rankings need a provider and are not estimated.");
      return await nativeAnalyze(target);
    }
    if (module === "site-audit") {
      const rawUrl = input.trim() || project?.domain;
      if (!rawUrl) throw new Error("Enter a site URL or add a domain to this project.");
      const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const seedHost = new URL(url).hostname.toLowerCase();
      const extraUrls = auditQueueInput.split(/\n+/).map((value) => value.trim()).filter(Boolean).map((value) => /^https?:\/\//i.test(value) ? value : `https://${value}`);
      const sameHostExtras = extraUrls.filter((value) => { try { return new URL(value).hostname.toLowerCase() === seedHost; } catch { return false; } });
      let discoveryWarnings: string[] = [];
      let discoveredUrls = [url];
      const discoveryResponse = await fetch("/api/keywords/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, maxPages: auditPageLimit }), cache: "no-store" });
      const discovery = await discoveryResponse.json() as { pages?: Array<{ url?: string }>; warnings?: string[]; error?: string };
      if (discoveryResponse.ok) {
        discoveredUrls = (discovery.pages ?? []).map((page) => page.url ?? "").filter((pageUrl) => { try { return new URL(pageUrl).hostname.toLowerCase() === seedHost; } catch { return false; } });
        if (!discoveredUrls.includes(url)) discoveredUrls.unshift(url);
        discoveryWarnings = discovery.warnings ?? [];
      } else if (sameHostExtras.length === 0) {
        throw new Error(discovery.error || "Could not discover site pages for the audit.");
      } else {
        discoveryWarnings = [discovery.error || "Automatic page discovery failed; using the seed and URLs you entered."];
      }
      const queuedUrls = [...new Set([url, ...sameHostExtras, ...discoveredUrls.filter((pageUrl) => pageUrl !== url)])].slice(0, auditPageLimit);
      const completed: Array<{ url: string; report: Record<string, unknown> }> = [];
      const failedUrls: Array<{ url: string; error: string }> = [];
      for (let index = 0; index < queuedUrls.length; index += 2) {
        const batch = queuedUrls.slice(index, index + 2);
        const results = await Promise.all(batch.map(async (pageUrl) => {
          try {
            const response = await fetch("/api/full-audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetUrl: pageUrl, maxPages: 1, includeGsc: false, includeGeo: false, allowSimulated: false }), cache: "no-store" });
            const body = await response.json() as { report?: Record<string, unknown>; error?: string; details?: string };
            if (!response.ok || !body.report) throw new Error(body.details || body.error || "Audit failed.");
            return { pageUrl, report: body.report };
          } catch (error) {
            failedUrls.push({ url: pageUrl, error: error instanceof Error ? error.message : "Audit failed." });
            return null;
          }
        }));
        completed.push(...results.filter((item): item is { pageUrl: string; report: Record<string, unknown> } => Boolean(item)).map(({ pageUrl, report }) => ({ url: pageUrl, report })));
      }
      if (completed.length === 0) throw new Error(failedUrls[0]?.error || "No pages could be audited.");
      const pages = completed.map(({ url: pageUrl, report }) => {
        const technical = report.technicalHealth && typeof report.technicalHealth === "object" ? report.technicalHealth as Record<string, unknown> : {};
        const crawlability = report.crawlability && typeof report.crawlability === "object" ? report.crawlability as Record<string, unknown> : {};
        const onPage = report.onPage && typeof report.onPage === "object" ? report.onPage as Record<string, unknown> : {};
        const headings = report.headings && typeof report.headings === "object" ? report.headings as Record<string, unknown> : {};
        const title = String(onPage.title ?? "");
        const metaDescription = String(onPage.metaDescription ?? "");
        return { url: pageUrl, score: Number(report.overallScore) || null, statusCode: technical.statusCode ?? null, title: title || null, metaDescription: metaDescription || null, titlePixelWidth: getTitlePixelStatus(title).pixelWidth, titlePixelStatus: title ? getTitlePixelStatus(title).status : "Missing", titleGraphemes: graphemeSegments(title).length, metaDescriptionPixelWidth: getMetaDescPixelStatus(metaDescription).pixelWidth, metaDescriptionPixelStatus: metaDescription ? getMetaDescPixelStatus(metaDescription).status : "Missing", metaDescriptionGraphemes: graphemeSegments(metaDescription).length, wordCount: onPage.wordCount ?? null, primaryLanguage: onPage.primaryLanguage ?? null, h1Count: headings.h1Count ?? null, headingIssues: headings.issuesCount ?? null, canonicalUrl: crawlability.canonicalUrl ?? null, internalLinks: crawlability.totalInternalLinksDiscovered ?? null, externalLinks: crawlability.totalExternalLinksDiscovered ?? null, provenance: report.dataProvenance ?? null };
      });
      const issues = completed.flatMap(({ url: pageUrl, report }) => (Array.isArray(report.actionPlan) ? report.actionPlan : []).map((issue) => ({ ...(issue as Record<string, unknown>), url: pageUrl })));
      const scoreRows = pages.flatMap((page) => page.score == null ? [] : [page.score]);
      const averageScore = scoreRows.length ? Number((scoreRows.reduce((sum, value) => sum + value, 0) / scoreRows.length).toFixed(1)) : null;
      const now = new Date().toISOString();
      const summary = { primaryReport: completed[0]?.report ?? null, pageCount: pages.length, discoveryWarnings };
      await workspaceDb.siteAudits.add({ id: crypto.randomUUID(), projectId, seedUrl: url, pages, issues, summary, failedUrls, score: averageScore, createdAt: now });
      const notice = `${pages.length} page(s) audited${failedUrls.length ? `; ${failedUrls.length} failed` : ""}${extraUrls.length !== sameHostExtras.length ? `; cross-domain extras skipped` : ""}.`;
      setMessage(notice);
      return { pages, issues, failedUrls, summary, discoveryWarnings };
    }
    return {};
  };

  const runDataAction = () => void run(executeModule);
  if (module === "dashboard") return <DashboardContent projectId={projectId} projectName={project?.name ?? "Default"} domain={project?.domain ?? ""} keywords={keywords} prompts={prompts} runs={runs} audits={audits} gsc={gsc} reports={reports} backlinks={backlinks} rankTrackers={rankTrackers} rankHistory={rankHistory} context={projectContext} />;

  return <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8">
    <header className="space-y-2"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{project?.name ?? "Project"}</p><h1 className="text-3xl font-semibold tracking-tight text-text">{meta.title}</h1><p className="max-w-3xl text-sm leading-relaxed text-text-muted">{meta.description}</p></header>

    {module === "saved-keywords" && <section className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-text">Saved keywords <span className="text-sm font-normal text-text-muted">({keywords.length})</span></h2><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => downloadText("saved-keywords.json", JSON.stringify(keywords,null,2), "application/json")}>Export JSON</Button><Button variant="secondary" onClick={() => downloadText("saved-keywords.csv", ["keyword,volume,difficulty,intent,cpc,tags", ...keywords.map((row) => [row.keyword,row.volume ?? "",row.difficulty ?? "",row.intent ?? "",row.cpc ?? "",row.tags.join("|")].map((v) => `"${String(v).replaceAll('"','""')}"`).join(","))].join("\n"), "text/csv")}><Download className="mr-2 h-4 w-4" />Export CSV</Button></div></div>

      <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]"><input className={fieldClass} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Add a keyword to this project" /><input className={fieldClass} value={keywordTagsInput} onChange={(event) => setKeywordTagsInput(event.target.value)} placeholder="Tags: topic:..., intent:..., page:..., priority:..." /><Button onClick={() => void addKeyword(input, { tags: keywordTagsInput.split(",").map((tag) => tag.trim()).filter(Boolean) }).then(() => { setInput(""); setKeywordTagsInput(""); })}><Plus className="mr-2 h-4 w-4" />Save</Button></div>
      {keywords.length === 0 ? <p className="rounded-md bg-canvas p-4 text-sm text-text-muted">No keywords yet. Research a topic and save its results, or add one above.</p> : <SavedKeywordTable rows={keywords} onEditTags={(row) => { const value = window.prompt("Edit comma-separated tags", row.tags.join(", ")); if (value === null) return; const tags = [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))]; void workspaceDb.savedKeywords.update(row.id, { tags, updatedAt: new Date().toISOString() }); }} onTrack={async (row) => { window.location.href = `/research/keywords?seed=${encodeURIComponent(row.keyword)}`; }} />}
    </section>}

    {module === "context" && <section className={`${cardClass} space-y-4`}>
      <MarketControls countryCode={countryCode} languageCode={languageCode} locationName={locationName} onCountryChange={setProjectCountry} onLanguageChange={setProjectLanguage} onLocationChange={setLocationName} />
      <label className="block space-y-1.5 text-sm font-medium text-text">Primary domain<input className={fieldClass} value={context.primaryDomain} onChange={(e) => setContext({ ...context, primaryDomain: e.target.value })} placeholder="example.com" /></label>
      <div className="grid gap-4 md:grid-cols-2"><label className="space-y-1.5 text-sm font-medium text-text">Business overview<textarea className="min-h-28 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context.businessOverview} onChange={(e) => setContext({ ...context, businessOverview: e.target.value })} placeholder="What does this business do?" /></label><label className="space-y-1.5 text-sm font-medium text-text">Current goal<textarea className="min-h-28 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context.currentGoal} onChange={(e) => setContext({ ...context, currentGoal: e.target.value })} placeholder="What outcome matters most?" /></label></div>
      {["competitorsText","targetPagesText","lockedPagesText","changeLogsText"].map((key) => <label key={key} className="block space-y-1.5 text-sm font-medium text-text">{{competitorsText:"Competitor domains",targetPagesText:"Priority target pages",lockedPagesText:"Locked pages (agents must leave these alone)",changeLogsText:"45-day change log — one entry per line: date | URL | summary | locked until"}[key]}<textarea className="min-h-20 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context[key as keyof typeof context]} onChange={(e) => setContext({ ...context, [key]: e.target.value })} /></label>)}
      <Button onClick={async () => { if (!projectId) return; const now = new Date().toISOString(); const lines = context.changeLogsText.split(/\n+/).map((line) => line.split("|").map((v) => v.trim())).filter((line) => line.length >= 3); await workspaceDb.projectContext.put({ id: projectId, projectId, businessOverview: context.businessOverview, currentGoal: context.currentGoal, targetCountries: [countryCode], targetLanguages: [languageCode], primaryDomain: context.primaryDomain, competitors: context.competitorsText.split(/\n+/).map((v) => v.trim()).filter(Boolean), targetPages: context.targetPagesText.split(/\n+/).map((v) => v.trim()).filter(Boolean), lockedPages: context.lockedPagesText.split(/\n+/).map((v) => v.trim()).filter(Boolean), changeLogs: lines.map(([date,url,summary,lockedUntil]) => ({ changedAt: date || now, url: url ?? "", summary: summary ?? "", ...(lockedUntil ? { lockedUntil } : {}) })), updatedAt: now }); await workspaceDb.projects.update(projectId, { domain: context.primaryDomain, countryCode, languageCode, updatedAt: now }); setMessage("Project context saved in this browser."); }}><CheckMark />Save project context</Button>
      <div className="space-y-2 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-text">Workspace backup (projects only, no keys)</h3>
        <p className="text-xs text-text-muted">Export every project, keyword, prompt, audit and report in this browser workspace as JSON. SEO-Studio needs no API keys, so backups never contain credentials.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => void run(async () => { await downloadWorkspaceBackup(); return { exported: true }; })}>{busy ? "Working…" : "Export workspace (.json)"}</Button>
          <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-border bg-surface px-4 text-sm font-medium text-text hover:bg-canvas">Import workspace (.json)<input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; void run(async () => { const text = await file.text(); const count = await importWorkspaceBackup(text); return { importedProjects: count }; }); event.target.value = ""; }} /></label>
        </div>
      </div>
    </section>}

    {module === "agent-setup" && <AgentSetup />}

    {module === "reports" && <section className={`${cardClass} space-y-4`}>
      <p className="text-sm leading-relaxed text-text-muted">Reports include only data already stored in this project. Missing provider data stays marked unavailable.</p>
      <Button onClick={async () => {
        if (!projectId) return;
        const now = new Date().toISOString();
        const selectedGsc = [...gsc].filter((snapshot) => (Date.parse(snapshot.endDate) - Date.parse(snapshot.startDate)) / 86_400_000 <= 35).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
        const latestByTracker = new Map<string, typeof rankHistory[number]>();
        for (const row of rankHistory) {
          const old = latestByTracker.get(row.trackerId);
          if (!old || Date.parse(row.checkedAt) > Date.parse(old.checkedAt)) latestByTracker.set(row.trackerId, row);
        }
        const rankingRows = rankTrackers.map((tracker) => ({ keyword: tracker.keyword, device: tracker.device, ...(latestByTracker.get(tracker.id) ?? { position: null, checkedAt: "" }) }));
        const positions = rankingRows.flatMap((row) => row.position == null ? [] : [row.position]);
        const averagePosition = positions.length ? Number((positions.reduce((sum, value) => sum + value, 0) / positions.length).toFixed(1)) : null;
        const host = project?.domain.trim().replace(/^https?:\/\//i, "").split("/")[0]?.toLowerCase() ?? "";
        const citingRuns = host ? runs.filter((row) => row.citations.some((citation) => { try { const citationHost = new URL(citation).hostname.toLowerCase(); return citationHost === host || citationHost.endsWith(`.${host}`); } catch { return false; } })).length : 0;
        const latestBacklink = backlinks[0];
        const overview = latestBacklink ? safeRows(latestBacklink.overview)[0] ?? latestBacklink.overview : null;
        const totalVolume = keywords.reduce((sum, row) => sum + (row.volume ?? 0), 0);
        const contextData = projectContext ? { businessOverview: projectContext.businessOverview, currentGoal: projectContext.currentGoal, targetCountries: projectContext.targetCountries, targetLanguages: projectContext.targetLanguages, primaryDomain: projectContext.primaryDomain, competitors: projectContext.competitors, priorityPages: projectContext.targetPages, lockedPages: projectContext.lockedPages, changeLogs: projectContext.changeLogs } : null;
        const auditIssues = audits.flatMap((audit) => audit.issues.slice(0, 30).map((issue) => ({ ...issue, auditUrl: audit.seedUrl })));
        const data: Record<string, unknown> = {
          project: project?.name ?? "Default",
          domain: project?.domain || null,
          generatedAt: now,
          provenance: "Measured and simulated records are preserved with their source labels; absent data is unavailable.",
          executiveSummary: {
            trackedKeywords: `${rankTrackers.length} tracked · ${averagePosition ?? "position unavailable"} average position`,
            totalSavedSearchVolume: totalVolume.toLocaleString(),
            gsc28DayClicks: selectedGsc ? selectedGsc.rows.reduce((sum, row) => sum + row.clicks, 0).toLocaleString() : "Unavailable",
            gsc28DayImpressions: selectedGsc ? selectedGsc.rows.reduce((sum, row) => sum + row.impressions, 0).toLocaleString() : "Unavailable",
            aiDomainCitationRate: runs.length && host ? `${Math.round(citingRuns / runs.length * 100)}%` : "Unavailable",
            backlinks: overview ? Number((overview as Record<string, unknown>).backlinks ?? (overview as Record<string, unknown>).backlinks_count) || "Unavailable" : "Unavailable",
            referringDomains: overview ? Number((overview as Record<string, unknown>).referring_domains ?? (overview as Record<string, unknown>).referring_domains_count) || latestBacklink?.referringDomains.length || "Unavailable" : "Unavailable",
            latestAuditHealthScore: audits[0]?.score ?? "Unavailable",
          },
          projectContext: contextData,
          topKeywords: [...keywords].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)).slice(0, 20).map(({ keyword, volume, difficulty, intent, cpc, monthlyTrends, tags }) => ({ keyword, volume: volume ?? null, difficulty: difficulty ?? null, intent: intent ?? "Unavailable", cpc: cpc ?? null, monthlyTrends: monthlyTrends ?? [], tags })),
          rankTracking: rankingRows,
          backlinkSnapshot: latestBacklink ? { domain: latestBacklink.domain, checkedAt: latestBacklink.checkedAt, overview, dofollowOverview: latestBacklink.dofollowOverview ?? null, nofollowOverview: latestBacklink.nofollowOverview ?? null, referringDomains: latestBacklink.referringDomains, anchors: latestBacklink.anchors ?? [], brokenLinks: latestBacklink.brokenLinks, competitorLinkGap: latestBacklink.competitorLinkGap ?? [] } : null,
          aiVisibilityRuns: runs.slice(0, 20).map(({ prompt, models, brandMentioned, citations, runAt, dataProvenance }) => ({ prompt, models, brandMentioned, citations, runAt, provenance: dataProvenance ?? "measured" })),
          gscSnapshots: gsc.slice(0, 5).map((snapshot) => ({ siteUrl: snapshot.siteUrl, startDate: snapshot.startDate, endDate: snapshot.endDate, dimensions: snapshot.dimensions, dataProvenance: snapshot.dataProvenance ?? "measured", rows: snapshot.rows.slice(0, 100) })),
          audits: audits.slice(0, 3).map(({ seedUrl, score, createdAt, dataProvenance, issues }) => ({ seedUrl, score, createdAt, provenance: dataProvenance ?? "measured", issueCount: issues.length })),
          auditIssues,
          localGridSnapshots: localGrids.slice(0, 5),
        };
        const title = `${project?.name ?? "Project"} SEO report`;
        const row: WorkspaceReport = { id: crypto.randomUUID(), projectId, title, type: "workspace-summary", jsonData: data, htmlContent: buildStandaloneReport(title, data), createdAt: now };
        await workspaceDb.reports.add(row);
        setOutput({ executiveSummary: data.executiveSummary, exports: ["HTML", "JSON", "Markdown", "CSV", "PDF (print)"] });
        setMessage("A local report was saved with project metrics, keyword opportunities, rankings, GSC, backlinks, AI visibility, and audit data.");
        downloadText("seo-report.html", row.htmlContent ?? "", "text/html");
      }}><Sparkles className="mr-2 h-4 w-4" />Generate project report</Button>
      {reports.length > 0 && <div className="space-y-2">{reports.map((report) => <div key={report.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-canvas p-3"><span className="text-sm font-medium text-text">{report.title} <span className="text-text-muted">· {new Date(report.createdAt).toLocaleDateString()}</span></span><div className="flex flex-wrap gap-2">{(["html", "pdf", "markdown", "csv", "json"] as const).map((format) => <Button key={format} size="sm" variant="secondary" onClick={() => { try { exportReport(report, format); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not export report."); } }}>{format.toUpperCase()}</Button>)}</div></div>)}</div>}
    </section>}

    {module === "keyword-research" && output !== null && <section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Keyword opportunities from live pages</h2><p className="text-xs text-text-muted">Discovered by crawling the target site — no search-volume or difficulty estimates are made.</p>{safeRows((output as { candidates?: unknown }).candidates).length === 0 ? <p className="text-sm text-text-muted">No keyword candidates were discovered on those pages.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{["Keyword", "Intent", "Score"].map((label) => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead><tbody>{safeRows((output as { candidates?: unknown }).candidates).map((row, index) => <tr key={`${String(row.keyword ?? "keyword")}-${index}`} className="border-b border-border/70"><td className="px-3 py-2 font-medium text-text">{String(row.keyword ?? "—")}</td><td className="px-3 py-2 text-text-muted">{String(row.intent ?? "—")}</td><td className="px-3 py-2 text-text-muted">{row.score == null ? "—" : Number(row.score).toFixed(1)}</td></tr>)}</tbody></table></div>}</section>}

    {(module === "keyword-research" || module === "domain-overview" || module === "backlinks" || module === "local-seo" || module === "site-audit" || module === "prompt-research" || module === "prompt-explorer") && <section className={`${cardClass} space-y-4`}>
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <input className={fieldClass} value={input} onChange={(event) => setInput(event.target.value)} placeholder={module === "keyword-research" ? "Seed topic, e.g. boutique hotel Dhaka" : module === "domain-overview" || module === "backlinks" ? project?.domain || "example.com" : module === "site-audit" ? project?.domain || "https://example.com" : module === "prompt-research" ? "Topic or product category" : module === "prompt-explorer" ? "Ask a customer-style search prompt" : module === "local-seo" ? "Business page URL or domain" : "Keyword seed or domain to analyze"} />
        <Button onClick={runDataAction} disabled={busy || (module === "prompt-explorer" && !input.trim())}>{busy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Working…</> : <><RefreshCw className="mr-2 h-4 w-4" />{module === "keyword-research" ? "Research keywords" : module === "domain-overview" ? "Analyze domain" : module === "backlinks" ? "Map links" : module === "prompt-research" ? "Generate prompts" : module === "prompt-explorer" ? "Run prompt" : module === "site-audit" ? "Discover + audit pages" : module === "local-seo" ? "Extract local signals" : "Run"}</>}</Button>
      </div>
      {module === "prompt-research" && recentGscQueries.length > 0 && <div className="space-y-2"><p className="text-xs font-medium text-text-muted">Start from a saved GSC query</p><div className="flex flex-wrap gap-2">{recentGscQueries.map((row) => <button key={row.query} onClick={() => setInput(row.query)} className="rounded-full border border-border bg-canvas px-3 py-1.5 text-xs text-text hover:border-brand" title={`${row.clicks} clicks · ${row.impressions} impressions`}>{row.query}</button>)}</div></div>}
      {module === "site-audit" && <div className="space-y-3"><label className="block space-y-1.5 text-sm font-medium text-text">Extra same-site URLs (optional, one per line)<textarea className="min-h-24 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={auditQueueInput} onChange={(event) => setAuditQueueInput(event.target.value)} placeholder="https://example.com/services\nhttps://example.com/about" /></label><label className="flex items-center gap-3 text-sm text-text-muted">Maximum pages<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={auditPageLimit} onChange={(event) => setAuditPageLimit(Number(event.target.value) as 5 | 10 | 25)}><option value={5}>5 pages</option><option value={10}>10 pages</option><option value={25}>25 pages</option></select><span>Auto-discovery follows same-site links; extra URLs from other hosts are skipped.</span></label></div>}
      {module === "prompt-explorer" && <div className="flex flex-wrap gap-3"><label className="flex items-center gap-2 text-sm text-text-muted">Page to analyze<input className={`${fieldClass} min-w-72`} value={secondInput} onChange={(event) => setSecondInput(event.target.value)} placeholder={project?.domain || "https://example.com/page"} /></label></div>}
      {(module === "prompt-explorer" || module === "prompt-research") && <p className="text-xs text-text-muted">100% native: analysis runs in pure code against live page content. No LLM or provider API is called, and saved project context never leaves this browser.</p>}




      {module === "site-audit" && <p className="text-xs text-text-muted">Crawls up to {auditPageLimit} same-site pages and runs the existing measured audit on each. Findings and page details are saved in this browser project; simulated data is disabled.</p>}

    </section>}

    {module === "domain-overview" && output !== null && <NativeDomainResults data={output} />}
    {module === "backlinks" && output !== null && <NativeLinkResults data={output} />}
    {module === "prompt-explorer" && output !== null && <NativePromptResults data={output} />}
    {module === "site-audit" && <SiteAuditResults audit={audits[0]} />}

    {module === "local-seo" && output !== null && <NativeLocalResults data={output} />}

        {module === "prompt-tracking" && <PromptTrackingContent prompts={prompts} runs={runs} domain={projectContext?.primaryDomain || project?.domain || ""} competitors={projectContext?.competitors ?? []} />}


    {module === "gsc-insights" && <section className={`${cardClass} space-y-4`}>
      <h2 className="text-lg font-semibold text-text">Search Console, imported locally</h2>
      <p className="text-sm leading-relaxed text-text-muted">SEO-Studio no longer runs a browser OAuth connection. Export your data from Google Search Console (Performance → Export → CSV), then analyze it offline in the Search Console importer — clicks, impressions and positions stay on this device.</p>
      <Link href="/search-console" className="inline-flex h-10 items-center rounded-md bg-brand px-4 text-sm font-medium text-brand-fg hover:opacity-90">Open Search Console CSV importer</Link>
      {gsc[0] ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{["Query", "Clicks", "Impressions", "CTR", "Position"].map((label) => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{gsc[0].rows.slice(0, 100).map((row, index) => <tr key={`${row.keys.join("-")}-${index}`} className="border-b border-border/70"><td className="px-3 py-2 text-text">{row.keys.join(" · ")}</td><td className="px-3 py-2 text-text-muted">{row.clicks}</td><td className="px-3 py-2 text-text-muted">{row.impressions}</td><td className="px-3 py-2 text-text-muted">{(row.ctr * 100).toFixed(1)}%</td><td className="px-3 py-2 text-text-muted">{row.position.toFixed(1)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-text-muted">No imported snapshots saved in this project yet.</p>}
    </section>}
    {module === "saved-keywords" && null}
    {message && <p role="status" className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-text-muted">{message}</p>}
    {output !== null && <section className={`${cardClass} space-y-3`}><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-text">Native analysis result</h2><Button size="sm" variant="secondary" onClick={() => downloadText(`${module}-result.json`, JSON.stringify(output, null, 2), "application/json")}><Download className="mr-2 h-4 w-4" />Save JSON</Button></div><pre className="max-h-[32rem] overflow-auto rounded-md bg-canvas p-4 text-xs leading-relaxed text-text-muted">{JSON.stringify(output, null, 2)}</pre></section>}
  </div>;
}

function CheckMark() { return <span className="mr-2" aria-hidden="true">✓</span>; }

function TrendSparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-xs text-text-muted">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const points = values.map((value, index) => {
    const x = (index / (values.length - 1)) * 100;
    const y = max === min ? 12 : 22 - ((value - min) / (max - min)) * 20;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return <svg className="h-6 w-20 overflow-visible" viewBox="0 0 100 24" role="img" aria-label={`12-month search trend: ${values.join(", ")}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" className="text-brand" /></svg>;
}

function SavedKeywordTable({ rows, onEditTags, onTrack }: {
  rows: SavedKeyword[];
  onEditTags: (row: SavedKeyword) => void;
  onTrack: (row: SavedKeyword) => Promise<void>;
}) {
  const [globalFilter, setGlobalFilter] = React.useState("");
  const [sorting, setSorting] = React.useState<SortingState>([{ id: "volume", desc: true }]);
  const columns = React.useMemo<ColumnDef<SavedKeyword>[]>(() => [
    { accessorKey: "keyword", header: "Keyword", cell: (info) => <span className="font-medium text-text">{info.getValue<string>()}</span> },
    { accessorKey: "volume", header: "Monthly volume", cell: (info) => <span className="text-text-muted">{Number(info.getValue<number | undefined>() ?? 0).toLocaleString()}</span> },
    { accessorKey: "difficulty", header: "Difficulty", cell: (info) => <span className="text-text-muted">{info.getValue<number | undefined>() ?? "—"}</span> },
    { accessorKey: "intent", header: "Intent", cell: (info) => { const value = info.getValue<string | undefined>(); return value ? <span className="rounded-full bg-brand/10 px-2 py-1 text-xs capitalize text-text">{value}</span> : <span className="text-text-muted">—</span>; } },
    { accessorKey: "cpc", header: "CPC", cell: (info) => <span className="text-text-muted">{info.getValue<number | undefined>() == null ? "—" : `$${info.getValue<number>().toFixed(2)}`}</span> },
    { accessorKey: "monthlyTrends", header: "12-month trend", enableSorting: false, cell: (info) => <TrendSparkline values={info.getValue<number[] | undefined>() ?? []} /> },
    { accessorKey: "tags", header: "Tags", enableSorting: false, cell: (info) => <div className="flex max-w-64 flex-wrap gap-1">{info.getValue<string[]>().length ? info.getValue<string[]>().map((tag) => <span key={tag} className="rounded bg-canvas px-1.5 py-0.5 text-xs text-text-muted">{tag}</span>) : <span className="text-text-muted">—</span>}<button className="ml-1 text-xs text-brand hover:underline" onClick={() => onEditTags(info.row.original)}>Edit</button></div> },
    { id: "action", header: "Action", enableSorting: false, cell: (info) => <button className="text-brand hover:underline" onClick={() => void onTrack(info.row.original)}>Analyze</button> },
  ], [onEditTags, onTrack]);
  const table = useReactTable({
    data: rows,
    columns,
    state: { globalFilter, sorting },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  return <div className="space-y-3">
    <label className="block max-w-md space-y-1.5 text-sm font-medium text-text">Filter keywords<input className={fieldClass} value={globalFilter} onChange={(event) => setGlobalFilter(event.target.value)} placeholder="Search keyword, intent, or tag" /></label>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{table.getHeaderGroups().map((group) => group.headers.map((header) => <th key={header.id} className="px-3 py-2 font-medium">{header.isPlaceholder ? null : <button className={header.column.getCanSort() ? "hover:text-text" : "cursor-default"} onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header, header.getContext())}{header.column.getIsSorted() === "asc" ? " ↑" : header.column.getIsSorted() === "desc" ? " ↓" : ""}</button>}</th>))}</tr></thead><tbody>{table.getRowModel().rows.length ? table.getRowModel().rows.map((row) => <tr key={row.id} className="border-b border-border/70">{row.getVisibleCells().map((cell) => <td key={cell.id} className="px-3 py-2 align-middle">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>) : <tr><td colSpan={columns.length} className="px-3 py-5 text-center text-text-muted">No keywords match this filter.</td></tr>}</tbody></table></div>
  </div>;
}

function DashboardContent({ projectId, projectName, domain, keywords, prompts, runs, audits, gsc, reports, backlinks, rankTrackers, rankHistory, context }: {
  projectId: string | null; projectName: string; domain: string; keywords: SavedKeyword[]; prompts: AiPrompt[];
  runs: Array<{ brandMentioned: boolean; citations: string[]; dataProvenance?: "measured" | "simulated" }>; audits: Array<{ score: number | null; dataProvenance?: "measured" | "simulated"; createdAt: string }>;
  gsc: Array<{ startDate: string; endDate: string; checkedAt: string; dataProvenance?: "measured" | "simulated"; rows: Array<{ clicks: number; impressions: number }> }>; reports: WorkspaceReport[];
  backlinks: Array<{ overview: Record<string, unknown>; referringDomains: Array<Record<string, unknown>> }>;
  rankTrackers: Array<{ id: string; keyword: string }>;
  rankHistory: Array<{ trackerId: string; position: number | null; checkedAt: string }>;
  context?: { changeLogs: Array<{ url: string; changedAt: string; summary: string; lockedUntil?: string }> };
}) {
  const lastAudit = audits[0];
  const latestGsc28 = [...gsc].filter((snapshot) => {
    const duration = (Date.parse(snapshot.endDate) - Date.parse(snapshot.startDate)) / 86_400_000;
    return Number.isFinite(duration) && duration <= 35;
  }).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
  const clicks = latestGsc28?.rows.reduce((sum, row) => sum + row.clicks, 0) ?? 0;
  const impressions = latestGsc28?.rows.reduce((sum, row) => sum + row.impressions, 0) ?? 0;
  const lastBacklinks = backlinks[0];
  const backlinkOverview = lastBacklinks ? safeRows(lastBacklinks.overview)[0] ?? lastBacklinks.overview : {};
  const backlinkTotal = Number(backlinkOverview.backlinks ?? backlinkOverview.total_backlinks ?? backlinkOverview.backlinks_count) || 0;
  const referringDomainTotal = Number(backlinkOverview.referring_domains ?? backlinkOverview.referring_domains_count) || lastBacklinks?.referringDomains.length || 0;
  const latestByTracker = new Map<string, { position: number | null; checkedAt: string }>();
  for (const row of rankHistory) {
    const previous = latestByTracker.get(row.trackerId);
    if (!previous || Date.parse(row.checkedAt) > Date.parse(previous.checkedAt)) latestByTracker.set(row.trackerId, row);
  }
  const measuredPositions = [...latestByTracker.values()].flatMap((row) => row.position === null ? [] : [row.position]);
  const averagePosition = measuredPositions.length ? (measuredPositions.reduce((sum, position) => sum + position, 0) / measuredPositions.length).toFixed(1) : "—";
  const projectHost = domain.trim().replace(/^https?:\/\//i, "").split("/")[0]?.toLowerCase() ?? "";
  const citingRuns = projectHost ? runs.filter((run) => run.citations.some((citation) => {
    try { const host = new URL(citation).hostname.toLowerCase(); return host === projectHost || host.endsWith(`.${projectHost}`); }
    catch { return false; }
  })).length : 0;
  const citationRate = runs.length && projectHost ? `${Math.round((citingRuns / runs.length) * 100)}%` : "—";
  const cutoff = Date.now() - 45 * 24 * 60 * 60 * 1000;
  const recentChanges = (context?.changeLogs ?? []).filter((item) => Date.parse(item.changedAt) >= cutoff).sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt));
  const tiles = [
    ["Tracked keywords · avg. position", `${rankTrackers.length} · ${averagePosition}`, measuredPositions.length ? "Latest saved live SERP checks" : "Positions come from Search Console CSV imports"],
    ["Saved search volume", keywords.reduce((sum, row) => sum + (row.volume ?? 0), 0).toLocaleString(), keywords.some((row) => row.tags.includes("demo")) ? "Includes fictional demo values" : "Native keyword discovery"],
    ["GSC 28-day clicks / impressions", latestGsc28 ? `${clicks.toLocaleString()} / ${impressions.toLocaleString()}` : "— / —", latestGsc28?.dataProvenance === "simulated" ? "DEMO ONLY · fictional data" : latestGsc28 ? "Latest snapshot spanning up to 35 days" : "Import a Search Console CSV export to begin"],
    ["AI visibility citation rate", citationRate, runs.some((row) => row.dataProvenance === "simulated") ? "DEMO ONLY · fictional run included" : projectHost ? `${citingRuns} of ${runs.length} saved runs cited this domain` : "Add the project domain to measure citations"],
    ["Backlinks / referring domains", lastBacklinks ? `${backlinkTotal.toLocaleString()} / ${referringDomainTotal.toLocaleString()}` : "—", lastBacklinks?.overview.provenance === "simulated" ? "DEMO ONLY · fictional data" : lastBacklinks ? "Latest saved snapshot" : "Run Link Graph for on-page links"],
    ["Latest audit score", lastAudit?.score == null ? "—" : `${lastAudit.score}/100`, lastAudit?.dataProvenance === "simulated" ? "DEMO ONLY · fictional data" : lastAudit ? new Date(lastAudit.createdAt).toLocaleDateString() : "No saved audit yet"],
  ];
  const activity = [
    ...rankHistory.map((row) => ({ when: row.checkedAt, label: `SERP check saved${rankTrackers.find((tracker) => tracker.id === row.trackerId) ? ` · ${rankTrackers.find((tracker) => tracker.id === row.trackerId)!.keyword}` : ""}` })),
    ...audits.map((row) => ({ when: row.createdAt, label: `Site audit saved · ${row.score ?? "score unavailable"}` })),
    ...reports.map((row) => ({ when: row.createdAt, label: `Report saved · ${row.title}` })),
    ...prompts.map((row) => ({ when: row.createdAt, label: `Prompt saved · ${row.prompt}` })),
    ...keywords.map((row) => ({ when: row.updatedAt, label: `Keyword saved · ${row.keyword}` })),
  ].sort((a, b) => Date.parse(b.when) - Date.parse(a.when)).slice(0, 8);
  return <main className="mx-auto max-w-7xl space-y-7 px-4 py-8 md:px-8"><header className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand">Local project · {projectName}</p><h1 className="text-3xl font-semibold tracking-tight text-text">Dashboard</h1><p className="mt-2 text-sm text-text-muted">Your browser-only workspace overview. Everything runs natively in code — no API keys required.</p></div><Link href="/my-site/site-audit" className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline">Run a site audit <ArrowRight className="h-4 w-4" /></Link></header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{tiles.map(([label,value,hint]) => <article key={label} className={cardClass}><p className="text-sm text-text-muted">{label}</p><p className="mt-3 text-2xl font-semibold text-text">{value}</p><p className="mt-1 text-xs text-text-muted">{hint}</p></article>)}</div>
    <section className={`${cardClass} space-y-4`}><h2 className="text-lg font-semibold text-text">Get started</h2><div className="grid gap-3 md:grid-cols-3"><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/research/keywords"><span className="font-medium text-text">Research keywords</span><span className="mt-1 block text-sm text-text-muted">Discover ideas and save them to this project.</span></Link><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/my-site/site-audit"><span className="font-medium text-text">Run a site audit</span><span className="mt-1 block text-sm text-text-muted">Use SEO-Studio’s crawl and audit checks.</span></Link><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/ai-tools/context"><span className="font-medium text-text">Set project context</span><span className="mt-1 block text-sm text-text-muted">Add goals, competitors, priority pages, and page locks.</span></Link></div></section>
    <V4CommandCenter />
    <div className="grid gap-4 lg:grid-cols-2"><section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Recent activity</h2>{activity.length ? <ul className="space-y-2">{activity.map((item, index) => <li key={`${item.when}-${index}`} className="flex justify-between gap-3 border-b border-border/70 pb-2 text-sm"><span className="text-text">{item.label}</span><time className="shrink-0 text-xs text-text-muted">{new Date(item.when).toLocaleDateString()}</time></li>)}</ul> : <p className="text-sm text-text-muted">Your saved work will appear here.</p>}</section><section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Project changes · last 45 days</h2>{recentChanges.length ? <ul className="space-y-2">{recentChanges.map((item, index) => <li key={`${item.changedAt}-${index}`} className="border-b border-border/70 pb-2"><p className="text-sm font-medium text-text">{item.summary}</p><p className="mt-1 text-xs text-text-muted">{item.url} · {new Date(item.changedAt).toLocaleDateString()}{item.lockedUntil ? ` · locked until ${item.lockedUntil}` : ""}</p></li>)}</ul> : <p className="text-sm text-text-muted">No changes have been logged in the last 45 days.</p>}</section></div>
    <p className="text-xs text-text-muted">{reports.length} saved report(s) · {prompts.length} saved prompt(s) · Project data stays in this browser workspace.</p>
  </main>;
}

function AgentSetup() {
  const [copied, setCopied] = React.useState(false);
  const [repoPath, setRepoPath] = React.useState("/absolute/path/to/SEO-Studio");
  const [client, setClient] = React.useState("Claude Code");
  const configPath = client === "Claude Code" ? ".mcp.json" : client === "Cursor" ? ".cursor/mcp.json" : ".agents/mcp_config.json";
  const server = { command: "npm", args: ["--prefix", `${repoPath.trim() || "/absolute/path/to/SEO-Studio"}/packages/mcp-server`, "run", "dev"], env: { SEO_STUDIO_MCP_STATE: "~/.seo-studio/local-mcp.json" } };
  const config = JSON.stringify({ mcpServers: { "seo-studio": server } }, null, 2);
  const skills = ["keyword-research", "competitor-analysis", "backlinks", "site-audit", "ai-visibility"];
  return <section className={`${cardClass} space-y-5`}><p className="text-sm leading-relaxed text-text-muted">The MCP server runs on your computer and keeps its own project file at <code>~/.seo-studio/local-mcp.json</code>. Replace the repository path below with the folder on this computer. Add the copied server entry to <code>{configPath}</code>.</p><label className="block space-y-1.5 text-sm font-medium text-text">Local SEO-Studio repository path<input className={fieldClass} value={repoPath} onChange={(event) => { setRepoPath(event.target.value); setCopied(false); }} /></label><label className="block space-y-1.5 text-sm font-medium text-text">Agent<select className={fieldClass} value={client} onChange={(event) => setClient(event.target.value)}><option>Claude Code</option><option>Cursor</option><option>Google Antigravity</option></select></label><p className="text-xs text-text-muted">No API keys are required: the MCP tools call SEO-Studio’s built-in native engines.</p><pre className="overflow-x-auto rounded-md bg-canvas p-4 text-xs text-text-muted">{config}</pre><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(config).then(() => setCopied(true))}>{copied ? "Copied" : "Copy MCP config"}</Button><div className="space-y-2 border-t border-border pt-4"><h3 className="text-sm font-semibold text-text">Agent skill files</h3><ul className="grid gap-2 sm:grid-cols-2">{skills.map((skill) => <li key={skill} className="flex items-center justify-between rounded-md bg-canvas px-3 py-2 text-sm"><code className="text-text">{skill}</code><span className="text-xs text-emerald-600">Included</span></li>)}</ul></div><div className="flex flex-wrap gap-3"><Link className="text-sm text-brand hover:underline" href="https://docs.anthropic.com/en/docs/claude-code/mcp">Claude Code MCP guide</Link><Link className="text-sm text-brand hover:underline" href="https://docs.cursor.com/context/mcp">Cursor MCP guide</Link><Link className="text-sm text-brand hover:underline" href="https://antigravity.google/docs/mcp/">Google Antigravity MCP guide</Link></div></section>;
}
