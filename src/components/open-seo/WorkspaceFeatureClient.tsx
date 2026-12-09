"use client";

import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { ArrowRight, Download, LoaderCircle, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getGscAccessToken, readByokSettings } from "@/lib/storage/key-vault";
import { useActiveProjectId } from "@/lib/storage/use-active-project";
import { workspaceDb, type AiPrompt, type SavedKeyword, type SiteAudit, type WorkspaceReport } from "@/lib/storage/workspace-db";
import { getMetaDescPixelStatus, getTitlePixelStatus } from "@/engine/pixelCalculator";
import { graphemeSegments } from "@/engine/bengali-widths";

export type WorkspaceModule =
  | "dashboard" | "keyword-research" | "domain-overview" | "backlinks"
  | "prompt-research" | "prompt-explorer" | "prompt-tracking" | "gsc-insights"
  | "rank-tracking" | "local-seo" | "saved-keywords" | "site-audit"
  | "reports" | "context" | "agent-setup";

type AiProbeResult = {
  provider: "openrouter" | "ollama";
  model: string;
  text: string;
  brandMentioned: boolean;
  domainCited: boolean;
  competitorMentions?: string[];
  citations: string[];
  error?: string;
};

const TITLES: Record<WorkspaceModule, { title: string; description: string }> = {
  dashboard: { title: "Project dashboard", description: "A private overview of the active browser project." },
  "keyword-research": { title: "Keyword Research", description: "Find keyword ideas and hydrate their metrics with your DataForSEO account." },
  "domain-overview": { title: "Domain Overview", description: "Inspect a domain’s ranking keywords with your own DataForSEO key." },
  backlinks: { title: "Backlinks", description: "Review backlink totals and referring domains from your DataForSEO account." },
  "prompt-research": { title: "Prompt Research", description: "Draft search prompts for the topics and questions that matter to your project." },
  "prompt-explorer": { title: "Prompt Explorer", description: "Run the same prompt across OpenRouter or a local Ollama model." },
  "prompt-tracking": { title: "Prompt Tracking", description: "Keep prompt runs and citation evidence in this browser project." },
  "gsc-insights": { title: "GSC Insights", description: "Review Search Console queries with browser-session OAuth." },
  "rank-tracking": { title: "Rank Tracking", description: "Run a live SERP check for a saved keyword and keep its history locally." },
  "local-seo": { title: "Local SEO", description: "Check local map results for a business query and target location." },
  "saved-keywords": { title: "Saved Keywords", description: "Organize the active project’s keyword list and promote terms to rank tracking." },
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

function firstTaskResult(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const root = value as Record<string, unknown>;
  const tasks = Array.isArray(root.tasks) ? root.tasks : [];
  const firstTask = tasks.find((task): task is Record<string, unknown> => Boolean(task && typeof task === "object" && !Array.isArray(task)));
  const results = Array.isArray(firstTask?.result) ? firstTask.result : Array.isArray(root.result) ? root.result : [];
  return results.find((row): row is Record<string, unknown> => Boolean(row && typeof row === "object" && !Array.isArray(row))) ?? {};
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

function normalizePageUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${url.pathname}${url.search}`;
  } catch {
    return "";
  }
}

function estimateSentiment(text: string): "Positive" | "Neutral" | "Negative" {
  const normalized = text.toLowerCase();
  const positive = ["recommend", "recommended", "best", "excellent", "great", "helpful", "reliable", "trusted", "positive", "love"];
  const negative = ["avoid", "poor", "bad", "worst", "unreliable", "problem", "negative", "not recommend", "complaint", "risk"];
  const positiveHits = positive.filter((word) => normalized.includes(word)).length;
  const negativeHits = negative.filter((word) => normalized.includes(word)).length;
  return positiveHits > negativeHits ? "Positive" : negativeHits > positiveHits ? "Negative" : "Neutral";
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

function DomainOverviewResults({ data }: { data: unknown }) {
  if (!data || typeof data !== "object") return null;
  const result = data as Record<string, unknown>;
  const metrics = safeRows(result.overview)[0] ?? {};
  const metricGroups = metrics.metrics && typeof metrics.metrics === "object" ? metrics.metrics as Record<string, unknown> : {};
  const organicMetrics = metricGroups.organic && typeof metricGroups.organic === "object" ? metricGroups.organic as Record<string, unknown> : {};
  const paidMetrics = metricGroups.paid && typeof metricGroups.paid === "object" ? metricGroups.paid as Record<string, unknown> : {};
  const own = safeRows(result.rankedKeywords);
  const gaps = safeRows(result.competitorKeywordGap);
  const pageMap = new Map<string, { url: string; keywords: number; volume: number }>();
  const rowKeyword = (row: Record<string, unknown>) => {
    const nested = row.keyword_data && typeof row.keyword_data === "object" ? row.keyword_data as Record<string, unknown> : {};
    return String(nested.keyword ?? row.keyword ?? "—");
  };
  const rowPosition = (row: Record<string, unknown>) => {
    const nested = row.ranked_serp_element && typeof row.ranked_serp_element === "object" ? row.ranked_serp_element as Record<string, unknown> : {};
    const item = nested.serp_item && typeof nested.serp_item === "object" ? nested.serp_item as Record<string, unknown> : {};
    return item.rank_group ?? item.rank_absolute ?? row.rank_group ?? row.rank_absolute ?? "—";
  };
  for (const row of own) {
    const rankElement = row.ranked_serp_element && typeof row.ranked_serp_element === "object" ? row.ranked_serp_element as Record<string, unknown> : {};
    const serpItem = rankElement.serp_item && typeof rankElement.serp_item === "object" ? rankElement.serp_item as Record<string, unknown> : {};
    const url = String(serpItem.url ?? row.url ?? "");
    if (!url) continue;
    const nested = row.keyword_data && typeof row.keyword_data === "object" ? row.keyword_data as Record<string, unknown> : {};
    const info = nested.keyword_info && typeof nested.keyword_info === "object" ? nested.keyword_info as Record<string, unknown> : {};
    const previous = pageMap.get(url) ?? { url, keywords: 0, volume: 0 };
    pageMap.set(url, { url, keywords: previous.keywords + 1, volume: previous.volume + (Number(info.search_volume ?? nested.search_volume) || 0) });
  }
  const providerPages = safeRows(result.relevantPages).map((row) => {
    const groups = row.metrics && typeof row.metrics === "object" ? row.metrics as Record<string, unknown> : {};
    const organic = groups.organic && typeof groups.organic === "object" ? groups.organic as Record<string, unknown> : {};
    return { url: String(row.page_address ?? ""), keywords: Number(organic.count) || 0, volume: Number(organic.etv) || 0 };
  }).filter((row) => row.url);
  const pages = (providerPages.length ? providerPages : [...pageMap.values()].sort((a, b) => b.volume - a.volume)).slice(0, 20);
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Domain overview · {String(result.domain ?? "")}</h2>
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Estimated organic traffic" value={organicMetrics.etv ?? metrics.organic_etv ?? "Unavailable"} /><Metric label="Ranking keywords" value={organicMetrics.count ?? metrics.organic_count ?? metrics.total_count ?? "Unavailable"} /><Metric label="Estimated paid traffic" value={paidMetrics.etv ?? paidMetrics.estimated_paid_traffic_cost ?? "Unavailable"} /></div>
    <div><h3 className="mb-2 font-medium text-text">Top ranking keywords</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Keyword</th><th className="px-2 py-2">Position</th><th className="px-2 py-2">Volume</th><th className="px-2 py-2">Difficulty</th></tr></thead><tbody>{own.slice(0, 50).map((row,index) => { const nested = row.keyword_data && typeof row.keyword_data === "object" ? row.keyword_data as Record<string, unknown> : {}; return <tr key={`${rowKeyword(row)}-${index}`} className="border-b border-border/70"><td className="px-2 py-2 text-text">{rowKeyword(row)}</td><td className="px-2 py-2 text-text-muted">{String(rowPosition(row))}</td><td className="px-2 py-2 text-text-muted">{String((nested.keyword_info as Record<string, unknown> | undefined)?.search_volume ?? nested.search_volume ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(nested.keyword_properties && typeof nested.keyword_properties === "object" ? (nested.keyword_properties as Record<string, unknown>).keyword_difficulty ?? "—" : "—")}</td></tr>; })}{own.length === 0 && <tr><td colSpan={4} className="px-2 py-4 text-text-muted">No ranking keywords returned.</td></tr>}</tbody></table></div></div>
    <div><h3 className="mb-2 font-medium text-text">Top ranking pages</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Page URL</th><th className="px-2 py-2">Ranking keywords</th><th className="px-2 py-2">{providerPages.length ? "Estimated monthly organic traffic" : "Combined search volume"}</th></tr></thead><tbody>{pages.map((page) => <tr key={page.url} className="border-b border-border/70"><td className="max-w-lg break-all px-2 py-2 text-text">{page.url}</td><td className="px-2 py-2 text-text-muted">{page.keywords.toLocaleString()}</td><td className="px-2 py-2 text-text-muted">{page.volume.toLocaleString()}</td></tr>)}{pages.length === 0 && <tr><td colSpan={3} className="px-2 py-4 text-text-muted">No page-level ranking data returned for this market.</td></tr>}</tbody></table></div></div>
    <div><h3 className="mb-2 font-medium text-text">Competitor keyword gaps <span className="text-xs font-normal text-text-muted">({gaps.length})</span></h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Keyword</th><th className="px-2 py-2">Competitor</th><th className="px-2 py-2">Position</th></tr></thead><tbody>{gaps.slice(0, 100).map((row,index) => <tr key={`${String(row.competitor)}-${rowKeyword(row)}-${index}`} className="border-b border-border/70"><td className="px-2 py-2 text-text">{rowKeyword(row)}</td><td className="px-2 py-2 text-text-muted">{String(row.competitor ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(rowPosition(row))}</td></tr>)}{gaps.length === 0 && <tr><td colSpan={3} className="px-2 py-4 text-text-muted">Add competitor domains in Project Context to compare keyword opportunities.</td></tr>}</tbody></table></div></div>
  </section>;
}

function BacklinksResults({ snapshot, search, setSearch, lowSpamOnly, setLowSpamOnly, dofollowOnly, setDofollowOnly }: {
  snapshot?: { overview: Record<string, unknown>; dofollowOverview?: Record<string, unknown>; nofollowOverview?: Record<string, unknown>; referringDomains: Array<Record<string, unknown>>; anchors?: Array<Record<string, unknown>>; brokenLinks: Array<Record<string, unknown>>; competitorLinkGap?: Array<Record<string, unknown>> };
  search: string; setSearch: (value: string) => void; lowSpamOnly: boolean; setLowSpamOnly: (value: boolean) => void; dofollowOnly: boolean; setDofollowOnly: (value: boolean) => void;
}) {
  if (!snapshot) return <section className={cardClass}><p className="text-sm text-text-muted">Run a backlink check to save the profile, referring domains, broken links, and competitor gap.</p></section>;
  const overview = firstTaskResult(snapshot.overview);
  const dofollow = firstTaskResult(snapshot.dofollowOverview);
  const nofollow = firstTaskResult(snapshot.nofollowOverview);
  const filtered = snapshot.referringDomains.filter((row) => {
    const domain = String(row.domain ?? "");
    const backlinks = Number(row.backlinks ?? 0);
    const nofollow = Number(row.referring_pages_nofollow ?? row.backlinks_nofollow ?? 0);
    const spam = Number(row.backlinks_spam_score ?? 0);
    return domain.toLowerCase().includes(search.trim().toLowerCase()) && (!lowSpamOnly || spam <= 10) && (!dofollowOnly || backlinks > nofollow);
  });
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Backlink profile · {String(overview.target ?? "")}</h2>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Metric label="Backlinks" value={overview.backlinks ?? "Unavailable"} /><Metric label="Referring domains" value={overview.referring_domains ?? "Unavailable"} /><Metric label="Links per referring domain" value={Number(overview.backlinks) && Number(overview.referring_domains) ? (Number(overview.backlinks) / Number(overview.referring_domains)).toFixed(1) : "Unavailable"} /><Metric label="Dofollow backlinks" value={dofollow.backlinks ?? "Unavailable"} /><Metric label="Nofollow backlinks" value={nofollow.backlinks ?? "Unavailable"} /><Metric label="Backlink spam score" value={overview.backlinks_spam_score ?? "Unavailable"} /></div>
    <div className="grid gap-4 md:grid-cols-2"><div><h3 className="mb-2 font-medium text-text">Link type distribution</h3><pre className="max-h-40 overflow-auto rounded-md bg-canvas p-3 text-xs text-text-muted">{JSON.stringify(overview.referring_links_types ?? overview.referring_links_attributes ?? {}, null, 2)}</pre></div><div><h3 className="mb-2 font-medium text-text">Referring domains</h3><input className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter by domain" /><div className="mt-2 flex flex-wrap gap-4 text-xs text-text-muted"><label className="flex items-center gap-2"><input type="checkbox" checked={dofollowOnly} onChange={(event) => setDofollowOnly(event.target.checked)} />Has dofollow links</label><label className="flex items-center gap-2"><input type="checkbox" checked={lowSpamOnly} onChange={(event) => setLowSpamOnly(event.target.checked)} />Spam score ≤ 10</label></div></div></div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Referring domain</th><th className="px-2 py-2">Backlinks</th><th className="px-2 py-2">Nofollow pages</th><th className="px-2 py-2">Spam score</th><th className="px-2 py-2">Domain rank</th></tr></thead><tbody>{filtered.slice(0, 100).map((row,index) => <tr key={`${String(row.domain)}-${index}`} className="border-b border-border/70"><td className="px-2 py-2 text-text">{String(row.domain ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.backlinks ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.referring_pages_nofollow ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.backlinks_spam_score ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.rank ?? "—")}</td></tr>)}{filtered.length === 0 && <tr><td colSpan={5} className="px-2 py-4 text-text-muted">No referring domains match these filters.</td></tr>}</tbody></table></div>
    <div><h3 className="mb-2 font-medium text-text">Anchor text distribution</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Anchor</th><th className="px-2 py-2">Backlinks</th><th className="px-2 py-2">Referring domains</th><th className="px-2 py-2">Spam score</th></tr></thead><tbody>{(snapshot.anchors ?? []).slice(0, 50).map((row,index) => <tr key={`${String(row.anchor)}-${index}`} className="border-b border-border/70"><td className="max-w-md break-words px-2 py-2 text-text">{String(row.anchor ?? "(no anchor text)")}</td><td className="px-2 py-2 text-text-muted">{String(row.backlinks ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.referring_domains ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.backlinks_spam_score ?? "—")}</td></tr>)}{!snapshot.anchors?.length && <tr><td colSpan={4} className="px-2 py-4 text-text-muted">No anchor rows were returned.</td></tr>}</tbody></table></div></div>
    <div><h3 className="mb-2 font-medium text-text">Competitor link gap <span className="text-xs font-normal text-text-muted">({snapshot.competitorLinkGap?.length ?? 0})</span></h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Linking domain</th><th className="px-2 py-2">Competitor</th><th className="px-2 py-2">Backlinks</th></tr></thead><tbody>{(snapshot.competitorLinkGap ?? []).slice(0, 50).map((row,index) => <tr key={`${String(row.competitor)}-${String(row.domain)}-${index}`} className="border-b border-border/70"><td className="px-2 py-2 text-text">{String(row.domain ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.competitor ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.backlinks ?? "—")}</td></tr>)}{!snapshot.competitorLinkGap?.length && <tr><td colSpan={3} className="px-2 py-4 text-text-muted">Add competitors in Project Context, then run the check again.</td></tr>}</tbody></table></div></div>
    <div><h3 className="mb-2 font-medium text-text">Broken backlinks for recovery</h3><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted"><th className="px-2 py-2">Source URL</th><th className="px-2 py-2">Destination URL</th><th className="px-2 py-2">Referring domain</th></tr></thead><tbody>{snapshot.brokenLinks.slice(0, 100).map((row,index) => <tr key={`${String(row.url_from)}-${index}`} className="border-b border-border/70"><td className="max-w-sm break-all px-2 py-2 text-text">{String(row.url_from ?? "—")}</td><td className="max-w-sm break-all px-2 py-2 text-text-muted">{String(row.url_to ?? "—")}</td><td className="px-2 py-2 text-text-muted">{String(row.domain_from ?? "—")}</td></tr>)}{snapshot.brokenLinks.length === 0 && <tr><td colSpan={3} className="px-2 py-4 text-text-muted">No broken backlinks were returned.</td></tr>}</tbody></table></div></div>
  </section>;
}

function PromptTrackingContent({ prompts, runs, domain, competitors, onCheckGoogleOverview, hasDataForSeoKey, overviewEstimate }: {
  prompts: AiPrompt[]; runs: Array<{ id?: string; promptId?: string; prompt: string; brandMentioned: boolean; citations: string[]; runAt: string; models: string[]; results?: Array<Record<string, unknown>> }>; domain: string; competitors: string[];
  onCheckGoogleOverview: (prompt: AiPrompt) => void; hasDataForSeoKey: boolean; overviewEstimate: number;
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
  return <section className={`${cardClass} space-y-5`}>
    <h2 className="text-lg font-semibold text-text">Tracked prompts</h2>
    {prompts.length === 0 ? <p className="text-sm text-text-muted">No prompts saved yet. Use Prompt Research or run a prompt in Prompt Explorer to begin tracking.</p> : <div className="space-y-2">{prompts.map((prompt) => {
      const latestOverview = [...runs].sort((a, b) => Date.parse(b.runAt) - Date.parse(a.runAt)).find((row) => row.promptId === prompt.id && row.models.some((model) => model.includes("Google AI Overview")));
      const overviewResult = latestOverview?.results?.find((row) => row.provider === "dataforseo");
      const present = overviewResult?.present === true;
      return <div key={prompt.id} className="space-y-2 rounded-md bg-canvas p-3"><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-text">{prompt.prompt}</span><div className="flex flex-wrap items-center gap-3"><Link className="shrink-0 text-sm text-brand hover:underline" href={`/ai-visibility/prompt-explorer?prompt=${encodeURIComponent(prompt.prompt)}`}>Run with LLMs</Link><Button size="sm" variant="secondary" onClick={() => onCheckGoogleOverview(prompt)} disabled={!hasDataForSeoKey}>{latestOverview ? "Check again · Google AI Overview" : "Check Google AI Overview"}</Button></div></div>{latestOverview ? <p className="text-xs text-text-muted">Latest Google AI Overview check: {present ? "present" : "not present"} · {new Date(latestOverview.runAt).toLocaleString()} · DataForSEO SERP</p> : <p className="text-xs text-text-muted">No Google AI Overview check saved yet. Each check is one live SERP task, estimated at ${overviewEstimate.toFixed(4)} USD including the asynchronous overview option.</p>}</div>;
    })}</div>}
    {prompts.length > 0 && <p className="text-xs text-text-muted">Google AI Overview checks use a live Google SERP request. The estimate is based on your saved per-task rate plus the provider’s asynchronous overview option; check your account pricing before each request.</p>}
    <div className="grid gap-3 sm:grid-cols-2"><Metric label="Brand mention rate" value={runs.length ? `${mentionRate}% · ${runs.filter((row) => row.brandMentioned).length}/${runs.length} runs` : "Unavailable"} /><Metric label="Citations matching tracked domains" value={matchedCitations || "Unavailable"} /></div>
    <div><h3 className="mb-2 font-medium text-text">Citation share by domain</h3>{citationCounts.size <= 1 && !ownHost ? <p className="text-sm text-text-muted">Set a project domain and competitor domains in Project Context for a local citation comparison.</p> : <div className="space-y-2">{[...citationCounts.entries()].map(([host,count]) => { const percent = matchedCitations ? Math.round(count / matchedCitations * 100) : 0; return <div key={host} className="grid grid-cols-[minmax(0,180px)_1fr_54px] items-center gap-3 text-sm"><span className="truncate text-text" title={host}>{host}</span><div className="h-2 rounded-full bg-canvas"><div className="h-2 rounded-full bg-brand" style={{ width: `${percent}%` }} /></div><span className="text-right text-text-muted">{percent}%</span></div>; })}</div>}</div>
    <div><h3 className="mb-2 font-medium text-text">Prompt-by-prompt history and citation changes</h3>{grouped.size === 0 ? <p className="text-sm text-text-muted">Saved prompts will appear here after their first run.</p> : <div className="space-y-3">{[...grouped.entries()].map(([prompt,history]) => { const latest = history.at(-1)!; const previous = history.at(-2); const latestSet = new Set(latest.citations); const previousSet = new Set(previous?.citations ?? []); const added = [...latestSet].filter((url) => !previousSet.has(url)); const removed = [...previousSet].filter((url) => !latestSet.has(url)); return <article key={prompt} className="rounded-md bg-canvas p-3"><p className="font-medium text-text">{prompt}</p><p className="mt-1 text-xs text-text-muted">{history.length} run(s) · latest {new Date(latest.runAt).toLocaleString()} · {latest.brandMentioned ? "brand mention" : "no brand mention"} · {latest.models.join(", ")}</p><p className="mt-1 text-xs text-text-muted">{previous ? `Citation changes: +${added.length} / −${removed.length}` : `Initial citation set: ${latest.citations.length}`}</p>{(added.length > 0 || removed.length > 0) && <p className="mt-1 break-all text-xs text-text-muted">{[...added.map((url) => `+ ${url}`), ...removed.map((url) => `− ${url}`)].join(" · ")}</p>}</article>; })}</div>}</div>
  </section>;
}

function RankTrend({ rows }: { rows: Array<{ position: number | null }> }) {
  const values = rows.map((row) => row.position).filter((value): value is number => value != null).slice(-12);
  if (values.length < 2) return <span className="text-xs text-text-muted">Trend available after 2 checks</span>;
  const min = Math.min(...values); const max = Math.max(...values);
  const points = values.map((value,index) => `${(index / (values.length - 1) * 100).toFixed(1)},${(max === min ? 12 : 22 - ((max - value) / Math.max(1, max - min)) * 20).toFixed(1)}`).join(" ");
  return <svg className="h-6 w-24 text-brand" viewBox="0 0 100 24" role="img" aria-label={`Rank history: ${values.join(", ")}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

function AiComparisonResults({ data }: { data: unknown }) {
  if (!data || typeof data !== "object") return null;
  const values = (data as Record<string, unknown>).results;
  if (!Array.isArray(values)) return null;
  return <section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Model comparison</h2><div className="grid gap-3 lg:grid-cols-2">{values.map((value,index) => { const row = value && typeof value === "object" ? value as Record<string, unknown> : {}; const citations = Array.isArray(row.citations) ? row.citations.map(String) : []; const competitors = Array.isArray(row.competitorMentions) ? row.competitorMentions.map(String) : []; return <article key={`${String(row.provider ?? "provider")}-${String(row.model ?? "model")}-${index}`} className="rounded-lg border border-border bg-canvas p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium capitalize text-text">{String(row.provider ?? "Provider")} · {String(row.model ?? "Model")}</h3><div className="flex gap-1"><span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] text-brand">{row.brandMentioned ? "Brand mentioned" : "No brand mention"}</span><span className="rounded-full bg-brand/10 px-2 py-1 text-[10px] text-brand">{row.domainCited ? "Domain cited" : "Domain not cited"}</span><span className="rounded-full bg-canvas px-2 py-1 text-[10px] text-text-muted">{estimateSentiment(String(row.text ?? ""))} sentiment · heuristic</span></div></div>{competitors.length > 0 && <p className="mt-2 text-xs text-text-muted">Competitor domains mentioned: {competitors.join(", ")}</p>}{row.error ? <p className="mt-3 text-sm text-rose-700">{String(row.error)}</p> : <><p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-text-muted">{String(row.text ?? "No response text.")}</p><div className="mt-3 space-y-1">{citations.map((citation) => <p key={citation} className="break-all text-xs text-brand">{citation}</p>)}</div></>}</article>; })}</div></section>;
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

function JavascriptAuditResults({ audit }: { audit?: SiteAudit }) {
  if (!audit) return null;
  const extraction = audit.summary?.javascriptExtraction && typeof audit.summary.javascriptExtraction === "object"
    ? audit.summary.javascriptExtraction as Record<string, unknown>
    : {};
  if (extraction.requested !== true) return null;
  const actualCost = typeof extraction.actualCostUsd === "number" ? `$${extraction.actualCostUsd.toFixed(6)} USD` : "Unavailable in provider response";
  return <section className={`${cardClass} space-y-3`}>
    <div><h2 className="text-lg font-semibold text-text">JavaScript-rendered page extraction</h2><p className="mt-1 text-sm text-text-muted">DataForSEO OnPage · {String(extraction.extractedPages ?? 0)}/{String(extraction.requestedPages ?? audit.pages.length)} pages · actual task cost {actualCost}</p></div>
    {typeof extraction.error === "string" && extraction.error && <p className="rounded-md bg-amber-500/10 p-3 text-sm text-amber-800">{extraction.error}</p>}
    <div className="space-y-2">{audit.pages.map((raw, index) => {
      const page = raw as Record<string, unknown>;
      const rendered = page.javascriptExtraction && typeof page.javascriptExtraction === "object" ? page.javascriptExtraction as Record<string, unknown> : null;
      return <article key={`${String(page.url)}-${index}`} className="rounded-md bg-canvas p-3">
        <p className="break-all text-xs font-medium text-text">{String(page.url ?? "—")}</p>
        {rendered ? <><p className="mt-1 text-sm text-text">{String(rendered.title ?? "No rendered title")}</p><p className="mt-1 text-xs text-text-muted">{String(rendered.metaDescription ?? "No rendered description")} · {String(rendered.wordCount ?? "—")} words · H1/H2/H3 {String(rendered.h1Count ?? "—")}/{String(rendered.h2Count ?? "—")}/{String(rendered.h3Count ?? "—")} · internal/external links {String(rendered.internalLinks ?? "—")}/{String(rendered.externalLinks ?? "—")}</p></> : <p className="mt-1 text-xs text-text-muted">JavaScript-rendered extraction data unavailable for this page.</p>}
      </article>;
    })}</div>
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
  const [serpPreview, setSerpPreview] = React.useState<{ keyword: string; rows: Array<Record<string, unknown>>; features: string[] } | null>(null);
  const [input, setInput] = React.useState("");
  const [keywordTagsInput, setKeywordTagsInput] = React.useState("");
  const [secondInput, setSecondInput] = React.useState("");
  const [countryCode, setCountryCode] = React.useState("US");
  const [languageCode, setLanguageCode] = React.useState("en");
  const [locationName, setLocationName] = React.useState("");
  const [provider, setProvider] = React.useState<"openrouter" | "ollama">("openrouter");
  const [model, setModel] = React.useState("openai/gpt-4o-mini");
  const [comparisonProvider, setComparisonProvider] = React.useState<"none" | "openrouter" | "ollama">("none");
  const [comparisonModel, setComparisonModel] = React.useState("");
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [gridSize, setGridSize] = React.useState<3 | 5>(3);
  const [gscDimension, setGscDimension] = React.useState<"query" | "page" | "device">("query");
  const [context, setContext] = React.useState({ primaryDomain: "", businessOverview: "", currentGoal: "", competitorsText: "", targetPagesText: "", lockedPagesText: "", changeLogsText: "" });
  const [gscRows, setGscRows] = React.useState<Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }>>([]);
  const [backlinkSearch, setBacklinkSearch] = React.useState("");
  const [backlinkLowSpamOnly, setBacklinkLowSpamOnly] = React.useState(false);
  const [backlinkDofollowOnly, setBacklinkDofollowOnly] = React.useState(false);
  const [auditQueueInput, setAuditQueueInput] = React.useState("");
  const [auditPageLimit, setAuditPageLimit] = React.useState<5 | 10 | 25>(5);
  const [auditIncludeJavascript, setAuditIncludeJavascript] = React.useState(false);
  const settings = readByokSettings();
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
  const searchLocationPayload = () => locationName.trim()
    ? { location_name: locationName.trim() }
    : { location_code: selectedMarket.locationCode };

  React.useEffect(() => {
    if (module !== "prompt-explorer") return;
    const prompt = new URLSearchParams(window.location.search).get("prompt");
    if (prompt) setInput(prompt);
  }, [module]);

  const show = (value: unknown) => setOutput(value);
  const providerRequest = async (endpoint: string, payload: Array<Record<string, unknown>>) => {
    const response = await fetch("/api/openseo/dataforseo", {
      method: "POST", headers: { "Content-Type": "application/json", "X-DataForSEO-Key": settings.dataForSeoKey },
      body: JSON.stringify({ endpoint, payload }), cache: "no-store",
    });
    const body = await response.json() as { data?: unknown; error?: string };
    if (!response.ok) throw new Error(body.error || "DataForSEO request failed.");
    const data = body.data as { status_code?: number; status_message?: string; tasks_error?: number; tasks?: Array<{ status_code?: number; status_message?: string }> } | undefined;
    const failedTask = data?.tasks?.find((task) => Number(task.status_code ?? 0) >= 40000);
    if (Number(data?.status_code ?? 0) >= 40000 || Number(data?.tasks_error ?? 0) > 0) throw new Error(failedTask?.status_message || data?.status_message || "DataForSEO could not complete this task.");
    return data;
  };
  const aiRequest = async (prompt: string) => {
    const parseModels = (value: string) => [...new Set(value.split(/[,;\n]+/).map((item) => item.trim()).filter(Boolean))].slice(0, 5);
    const configurations = [{ provider, models: parseModels(model) }];
    if (comparisonProvider !== "none") configurations.push({ provider: comparisonProvider, models: parseModels(comparisonModel) });
    if (configurations.some((configuration) => configuration.models.length === 0)) throw new Error("Enter at least one model name for each selected provider.");
    const recentChanges = (projectContext?.changeLogs ?? []).filter((item) => Date.now() - Date.parse(item.changedAt) <= 45 * 24 * 60 * 60 * 1000);
    const contextForProvider = settings.shareProjectContextWithAi ? {
      projectName: project?.name ?? "",
      primaryDomain: projectContext?.primaryDomain || project?.domain || "",
      businessOverview: projectContext?.businessOverview ?? "",
      currentGoal: projectContext?.currentGoal ?? "",
      targetCountries: projectContext?.targetCountries ?? [],
      targetLanguages: projectContext?.targetLanguages ?? [],
      competitors: projectContext?.competitors ?? [],
      priorityPages: projectContext?.targetPages ?? [],
      lockedPages: projectContext?.lockedPages ?? [],
      recentChanges,
    } : null;
    const primaryDomain = normalizeDomainTarget(projectContext?.primaryDomain || project?.domain || "");
    const brandName = project?.name && project.name.toLowerCase() !== "default" ? project.name.trim() : primaryDomain.split(".")[0] || "";
    const competitors = [...new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter(Boolean))];
    const providerPrompt = contextForProvider
      ? `${prompt}\n\nActive SEO-Studio project context (user enabled context sharing):\n${JSON.stringify(contextForProvider, null, 2)}`
      : prompt;
    const resultsByProvider = await Promise.all(configurations.map(async (configuration): Promise<AiProbeResult[]> => {
      const headers: Record<string, string> = configuration.provider === "openrouter" ? { "X-OpenRouter-Key": settings.openRouterKey } : { "X-Ollama-Url": settings.ollamaBaseUrl };
      try {
        const response = await fetch("/api/openseo/ai-probe", {
          method: "POST", headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ provider: configuration.provider, prompts: [providerPrompt], models: configuration.models }),
          cache: "no-store",
        });
        const body = await response.json() as { results?: Array<Record<string, unknown> & { error?: string }>; error?: string };
        if (!response.ok) return configuration.models.map((modelName) => ({ provider: configuration.provider, model: modelName, text: "", brandMentioned: false, domainCited: false, citations: [], error: body.error || `${configuration.provider} request failed.` }));
        return (body.results ?? []).map((result,index) => {
          const text = String(result.text ?? "");
          const citations = Array.isArray(result.citations) ? result.citations.map(String) : [];
          const competitorMentions = competitors.filter((host) => text.toLowerCase().includes(host.toLowerCase()));
          const domainCited = Boolean(primaryDomain && citations.some((citation) => {
            const host = normalizeDomainTarget(citation);
            return host === primaryDomain || host.endsWith("." + primaryDomain);
          }));
          return { provider: configuration.provider, model: String(result.model ?? configuration.models[index] ?? ""), text, brandMentioned: Boolean(brandName && text.toLowerCase().includes(brandName.toLowerCase())), domainCited, competitorMentions, citations, ...(result.error ? { error: result.error } : {}) };
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : `${configuration.provider} request failed.`;
        return configuration.models.map((modelName) => ({ provider: configuration.provider, model: modelName, text: "", brandMentioned: false, domainCited: false, citations: [], error: message }));
      }
    }));
    const results = resultsByProvider.flat();
    const completed = results.filter((result) => !result.error);
    if (completed.length === 0) throw new Error(results[0]?.error || "No model returned a response.");
    return {
      models: results.map((result) => `${String(result.provider ?? provider)}:${String(result.model ?? "model")}`),
      results,
      text: String(completed[0]?.text ?? ""),
      brandMentioned: completed.some((result) => Boolean(result.brandMentioned)),
      domainCited: completed.some((result) => Boolean(result.domainCited)),
      citations: [...new Set(completed.flatMap((result) => Array.isArray(result.citations) ? result.citations.map(String) : []))],
    };
  };
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setMessage(""); setOutput(null);
    try { const result = await action(); show(result); }
    catch (error) { setMessage(error instanceof Error ? error.message : "The request failed."); }
    finally { setBusy(false); }
  };

  const fetchGscRows = async (dimensions: Array<"query" | "page" | "device">) => {
    if (!projectId) throw new Error("Your local project is still loading.");
    const token = getGscAccessToken();
    if (!token) throw new Error("Connect Google Search Console in Settings first. The access token is held in memory for this browser session.");
    const siteUrl = input.trim() || project?.domain;
    if (!siteUrl) throw new Error("Enter a Search Console property URL or set a project domain.");
    const startDate = getDate(secondInput === "90" ? 90 : 28);
    const endDate = getDate(3);
    const response = await fetch("/api/openseo/gsc", {
      method: "POST", headers: { "Content-Type": "application/json", "X-GSC-Token": token },
      body: JSON.stringify({ siteUrl, startDate, endDate, dimensions, rowLimit: 1000 }), cache: "no-store",
    });
    const body = await response.json() as { rows?: typeof gscRows; error?: string };
    if (!response.ok) throw new Error(body.error || "Search Console request failed.");
    const rows = body.rows ?? [];
    setGscRows(rows);
    await workspaceDb.gscSnapshots.add({ id: crypto.randomUUID(), projectId, siteUrl, startDate, endDate, dimensions, rows, dataProvenance: "measured", checkedAt: new Date().toISOString() });
    return rows;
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

  const refreshKeywordMetrics = async () => {
    const batch = keywords.slice(0, 700);
    if (!batch.length) throw new Error("Save keywords before refreshing metrics.");
    const targetKeywords = batch.map((row) => row.keyword);
    const [volumeData, difficultyData, intentData] = await Promise.all([
      providerRequest("keywords_data/google_ads/search_volume/live", [{ keywords: targetKeywords, ...searchLocationPayload(), language_code: languageCode }]),
      providerRequest("dataforseo_labs/google/bulk_keyword_difficulty/live", [{ keywords: targetKeywords, ...searchLocationPayload(), language_code: languageCode }]),
      providerRequest("dataforseo_labs/google/search_intent/live", [{ keywords: targetKeywords, ...searchLocationPayload(), language_code: languageCode }]),
    ]);
    const volumeRows = safeRows(volumeData);
    const difficultyByKeyword = new Map(safeRows(difficultyData).map((row) => [String(row.keyword ?? "").toLowerCase(), Number(row.keyword_difficulty)]));
    const intentByKeyword = new Map(safeRows(intentData).map((row) => {
      const intent = row.keyword_intent && typeof row.keyword_intent === "object" ? row.keyword_intent as Record<string, unknown> : {};
      return [String(row.keyword ?? "").toLowerCase(), String(intent.label ?? "")];
    }));
    for (const row of volumeRows) {
      const keyword = String(row.keyword ?? "").toLowerCase();
      const existing = batch.find((entry) => entry.keyword.toLowerCase() === keyword);
      if (!existing) continue;
      await workspaceDb.savedKeywords.put({
        ...existing,
        volume: Number(row.search_volume) || existing.volume,
        difficulty: difficultyByKeyword.get(keyword) || existing.difficulty,
        intent: intentByKeyword.get(keyword) || existing.intent,
        cpc: Number(row.cpc) || existing.cpc,
        monthlyTrends: Array.isArray(row.monthly_searches) ? row.monthly_searches.map((month) => Number((month as Record<string, unknown>).search_volume ?? 0)) : existing.monthlyTrends,
        updatedAt: new Date().toISOString(),
      });
    }
    setMessage(`Refreshed volume, difficulty, intent, CPC, and trends for ${volumeRows.length} keyword result(s) using three batched provider requests.`);
    return { volume: volumeData, difficulty: difficultyData, intent: intentData };
  };

  const savePrompt = async (prompt: string) => {
    if (!projectId || !prompt.trim()) return;
    const row: AiPrompt = { id: crypto.randomUUID(), projectId, prompt: prompt.trim(), tags: [], createdAt: new Date().toISOString() };
    await workspaceDb.aiPrompts.add(row);
  };

  const executeModule = async () => {
    if (!projectId) throw new Error("Your local project is still loading.");
    if (module === "keyword-research") {
      const data = await providerRequest("dataforseo_labs/google/keyword_suggestions/live", [{ keyword: input, ...searchLocationPayload(), language_code: languageCode, include_seed_keyword: true }]);
      const items = safeRows(data);
      for (const item of items) {
        const keywordData = item.keyword_data && typeof item.keyword_data === "object" ? item.keyword_data as Record<string, unknown> : undefined;
        const info = item.keyword_info && typeof item.keyword_info === "object" ? item.keyword_info as Record<string, unknown> : (keywordData?.keyword_info && typeof keywordData.keyword_info === "object" ? keywordData.keyword_info as Record<string, unknown> : {});
        const properties = item.keyword_properties && typeof item.keyword_properties === "object" ? item.keyword_properties as Record<string, unknown> : (keywordData?.keyword_properties && typeof keywordData.keyword_properties === "object" ? keywordData.keyword_properties as Record<string, unknown> : {});
        const intentInfo = item.search_intent_info && typeof item.search_intent_info === "object" ? item.search_intent_info as Record<string, unknown> : {};
        const keyword = String(item.keyword ?? keywordData?.keyword ?? "");
        const months = Array.isArray(info.monthly_searches) ? info.monthly_searches.map((month) => Number((month as Record<string, unknown>).search_volume ?? 0)) : undefined;
        if (keyword) await addKeyword(keyword, { volume: Number(info.search_volume ?? item.search_volume) || undefined, difficulty: Number(properties.keyword_difficulty ?? item.keyword_difficulty) || undefined, cpc: Number(info.cpc ?? item.cpc) || undefined, intent: String(intentInfo.main_intent ?? item.search_intent ?? "") || undefined, monthlyTrends: months });
      }
      setMessage(`Received ${items.length} suggestions. Any keyword data saved to this project.`);
      return data;
    }
    if (module === "domain-overview") {
      const domain = normalizeDomainTarget(input || project?.domain || "");
      if (!domain) throw new Error("Enter a domain or add one to the project first.");
      const targets = [domain, ...new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter((competitor) => competitor && competitor !== domain))].slice(0, 6);
      const [overview, relevantPages, ...ranked] = await Promise.all([
        providerRequest("dataforseo_labs/google/domain_rank_overview/live", [{ target: domain, ...searchLocationPayload(), language_code: languageCode }]),
        providerRequest("dataforseo_labs/google/relevant_pages/live", [{ target: domain, ...searchLocationPayload(), language_code: languageCode, limit: 100 }]),
        ...targets.map((target) => providerRequest("dataforseo_labs/google/ranked_keywords/live", [{ target, ...searchLocationPayload(), language_code: languageCode, limit: 100 }])),
      ]);
      const keywordRows = ranked.map((result, index) => ({ target: targets[index], rows: safeRows(result) }));
      const ownKeywords = new Set(keywordRows[0]?.rows.map((row) => String(row.keyword_data && typeof row.keyword_data === "object" ? (row.keyword_data as Record<string, unknown>).keyword ?? row.keyword : row.keyword).toLowerCase()) ?? []);
      const competitorGap = keywordRows.slice(1).flatMap(({ target, rows }) => rows.filter((row) => {
        const keywordData = row.keyword_data && typeof row.keyword_data === "object" ? row.keyword_data as Record<string, unknown> : {};
        return !ownKeywords.has(String(keywordData.keyword ?? row.keyword ?? "").toLowerCase());
      }).map((row) => ({ competitor: target, ...row })));
      return { domain, overview, relevantPages, rankedKeywords: keywordRows[0]?.rows ?? [], competitors: keywordRows.slice(1), competitorKeywordGap: competitorGap };
    }
    if (module === "backlinks") {
      const domain = normalizeDomainTarget(input || project?.domain || "");
      if (!domain) throw new Error("Enter a domain or add one to the project first.");
      const competitorDomains = [...new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter((competitor) => competitor && competitor !== domain))].slice(0, 5);
      const [overview, referringData] = await Promise.all([
        providerRequest("backlinks/summary/live", [{ target: domain }]),
        providerRequest("backlinks/referring_domains/live", [{ target: domain, limit: 100 }]),
      ]);
      const referringDomains = safeRows(referringData);
      const [brokenData, dofollowData, nofollowData, anchorData, ...competitorData] = await Promise.all([
        providerRequest("backlinks/backlinks/live", [{ target: domain, limit: 100, filters: [["is_broken", "=", true]] }]),
        providerRequest("backlinks/summary/live", [{ target: domain, backlinks_filters: ["dofollow", "=", true] }]),
        providerRequest("backlinks/summary/live", [{ target: domain, backlinks_filters: ["dofollow", "=", false] }]),
        providerRequest("backlinks/anchors/live", [{ target: domain, limit: 100, order_by: ["backlinks,desc"] }]),
        ...competitorDomains.map((competitor) => providerRequest("backlinks/referring_domains/live", [{ target: competitor, limit: 100 }])),
      ]);
      const brokenLinks = safeRows(brokenData);
      const anchors = safeRows(anchorData);
      const ownReferrers = new Set(referringDomains.map((row) => String(row.domain ?? row.domain_from ?? "").toLowerCase()));
      const competitorLinkGap = competitorData.flatMap((data, index) => safeRows(data).filter((row) => !ownReferrers.has(String(row.domain ?? row.domain_from ?? "").toLowerCase())).map((row) => ({ competitor: competitorDomains[index], ...row })));
      const snapshot = { id: crypto.randomUUID(), projectId, domain, overview: overview as Record<string, unknown>, dofollowOverview: dofollowData as Record<string, unknown>, nofollowOverview: nofollowData as Record<string, unknown>, referringDomains, anchors, brokenLinks, competitorLinkGap, checkedAt: new Date().toISOString() };
      await workspaceDb.backlinkSnapshots.add(snapshot);
      return { overview, referringDomains, competitorLinkGap, brokenLinks };
    }
    if (module === "prompt-research") {
      const result = await aiRequest(`Create 5 distinct buyer or informational search prompts about: ${input}. Return one prompt per line with no numbering.`);
      const text = String(result.text ?? "");
      const suggestions = text.split(/\n+/).map((line) => line.replace(/^\s*(?:[-*\d.)]+\s*)/, "").trim()).filter(Boolean).slice(0, 5);
      for (const prompt of suggestions) await savePrompt(prompt);
      setMessage(`Saved ${suggestions.length} prompts to this project.`);
      return { ...result, suggestions };
    }
    if (module === "prompt-explorer") {
      const result = await aiRequest(input);
      const row = { id: crypto.randomUUID(), projectId, prompt: input, models: result.models as string[], results: result.results as Array<Record<string, unknown>>, brandMentioned: Boolean(result.brandMentioned), citations: Array.isArray(result.citations) ? result.citations as string[] : [], runAt: new Date().toISOString() };
      await workspaceDb.aiVisibilityRuns.add(row);
      return result;
    }
    if (module === "gsc-insights") {
      return { rows: await fetchGscRows([gscDimension]) };
    }
    if (module === "rank-tracking") {
      const keyword = input.trim();
      if (!keyword) throw new Error("Enter or choose a saved keyword first.");
      const domain = project?.domain.trim().replace(/^https?:\/\//, "").split("/")[0]?.toLowerCase();
      if (!domain) throw new Error("Add your site domain in Project Context before checking its position.");
      const data = await providerRequest("serp/google/organic/live/advanced", [{ keyword, ...searchLocationPayload(), language_code: languageCode, device, os: device === "mobile" ? "android" : "windows", depth: 10 }]);
      const tracker = await workspaceDb.rankTrackers.where("projectId").equals(projectId).filter((row) => row.keyword.toLowerCase() === keyword.toLowerCase() && row.device === device).first();
      const trackerId = tracker?.id ?? crypto.randomUUID();
      if (!tracker) await workspaceDb.rankTrackers.add({ id: trackerId, projectId, keyword, device, locationCode: selectedMarket.locationCode, locationName: locationName.trim() || undefined, updatedAt: new Date().toISOString() });
      const organic = safeRows(data).filter((row) => row.type === "organic");
      const matched = organic.find((row) => {
        const rawUrl = String(row.url ?? row.link ?? "");
        const resultDomain = String(row.domain ?? "").toLowerCase();
        try { const host = new URL(rawUrl).hostname.toLowerCase(); return host === domain || host.endsWith(`.${domain}`); }
        catch { return resultDomain === domain || resultDomain.endsWith(`.${domain}`); }
      });
      const featureTypes = safeRows(data).map((row) => String(row.type ?? "")).filter((type) => ["ai_overview", "people_also_ask", "featured_snippet", "local_pack", "knowledge_graph"].includes(type));
      const matchedFeatures = Array.isArray(matched?.serp_item_types) ? matched.serp_item_types.map(String) : [];
      await workspaceDb.rankHistory.add({ id: crypto.randomUUID(), projectId, trackerId, position: matched ? Number(matched.rank_group ?? matched.rank_absolute) || null : null, checkedAt: new Date().toISOString(), features: [...new Set([...featureTypes, ...matchedFeatures])] });
      return data;
    }
    if (module === "local-seo") {
      const query = input.trim();
      if (!query) throw new Error("Enter a business name and local search phrase.");
      const [latitude, longitude] = secondInput.split(",").map(Number);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Enter the business center coordinates as latitude,longitude.");
      const radiusKm = 2;
      const step = (radiusKm * 2) / (gridSize - 1);
      const cells = Array.from({ length: gridSize * gridSize }, (_, index) => {
        const row = Math.floor(index / gridSize); const column = index % gridSize;
        const lat = latitude - radiusKm / 111 + row * step / 111;
        const lng = longitude - radiusKm / (111 * Math.max(0.2, Math.cos(latitude * Math.PI / 180))) + column * step / (111 * Math.max(0.2, Math.cos(latitude * Math.PI / 180)));
        return { lat, lng };
      });
      const data = await providerRequest("business_data/google/maps/live/advanced", cells.map((cell) => ({ keyword: query, location_coordinate: `${cell.lat.toFixed(5)},${cell.lng.toFixed(5)}`, language_code: languageCode, depth: 20 })));
      const taskResults = (data as { tasks?: unknown[] } | null)?.tasks ?? [];
      const targetBusiness = project?.name.trim().toLowerCase() ?? "";
      const mapped = cells.map((cell, index) => {
        const task = taskResults[index];
        const items = safeRows(task);
        const businesses = items.map((row, itemIndex) => ({ name: String(row.title ?? row.name ?? "").trim(), rank: Number(row.rank_group ?? row.rank_absolute) || itemIndex + 1 })).filter((item) => item.name);
        const target = targetBusiness ? businesses.find((item) => item.name.toLowerCase() === targetBusiness) : undefined;
        return { ...cell, rank: target?.rank ?? null, businessName: target?.name, businesses };
      });
      await workspaceDb.localGrids.add({ id: crypto.randomUUID(), projectId, keyword: query, centerLat: latitude, centerLng: longitude, gridSize, radiusKm, cells: mapped, checkedAt: new Date().toISOString() });
      setMessage(`${mapped.length} map positions checked. Results are stored in the active project.`);
      return data;
    }
    if (module === "site-audit") {
      if (auditIncludeJavascript && !settings.dataForSeoKey.trim()) throw new Error("Add your DataForSEO key in Settings before enabling JavaScript-rendered extraction.");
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
      const javascriptPages = new Map<string, Record<string, unknown>>();
      let javascriptExtractionError = "";
      let javascriptActualCost: number | null = null;
      if (auditIncludeJavascript) {
        try {
          let actualCost = 0;
          let costAvailable = false;
          for (let index = 0; index < completed.length; index += 20) {
            const batch = completed.slice(index, index + 20);
            const data = await providerRequest("on_page/instant_pages", batch.map(({ url: pageUrl }) => ({ url: pageUrl, enable_javascript: true, accept_language: languageCode })));
            const root = data as { tasks?: Array<{ cost?: number; result?: Array<{ items?: Array<Record<string, unknown>> }> }> };
            for (const task of root.tasks ?? []) {
              if (typeof task.cost === "number") { actualCost += task.cost; costAvailable = true; }
              for (const result of task.result ?? []) for (const item of result.items ?? []) {
                const meta = item.meta && typeof item.meta === "object" ? item.meta as Record<string, unknown> : {};
                const htags = meta.htags && typeof meta.htags === "object" ? meta.htags as Record<string, unknown> : {};
                const content = meta.content && typeof meta.content === "object" ? meta.content as Record<string, unknown> : {};
                const urlKey = normalizePageUrl(String(item.url ?? ""));
                if (!urlKey) continue;
                javascriptPages.set(urlKey, {
                  statusCode: item.status_code ?? null,
                  title: meta.title ?? null,
                  metaDescription: meta.description ?? null,
                  canonicalUrl: meta.canonical ?? null,
                  h1Count: Array.isArray(htags.h1) ? htags.h1.length : null,
                  h2Count: Array.isArray(htags.h2) ? htags.h2.length : null,
                  h3Count: Array.isArray(htags.h3) ? htags.h3.length : null,
                  wordCount: content.plain_text_word_count ?? null,
                  internalLinks: meta.internal_links_count ?? null,
                  externalLinks: meta.external_links_count ?? null,
                  renderedBy: "DataForSEO OnPage Instant Pages · JavaScript enabled",
                });
              }
            }
          }
          if (costAvailable) javascriptActualCost = Number(actualCost.toFixed(6));
        } catch (error) {
          javascriptExtractionError = error instanceof Error ? error.message : "JavaScript-rendered extraction failed.";
          discoveryWarnings.push(`JavaScript-rendered extraction failed: ${javascriptExtractionError}`);
        }
      }
      const pages = completed.map(({ url: pageUrl, report }) => {
        const technical = report.technicalHealth && typeof report.technicalHealth === "object" ? report.technicalHealth as Record<string, unknown> : {};
        const crawlability = report.crawlability && typeof report.crawlability === "object" ? report.crawlability as Record<string, unknown> : {};
        const onPage = report.onPage && typeof report.onPage === "object" ? report.onPage as Record<string, unknown> : {};
        const headings = report.headings && typeof report.headings === "object" ? report.headings as Record<string, unknown> : {};
        const title = String(onPage.title ?? "");
        const metaDescription = String(onPage.metaDescription ?? "");
        return { url: pageUrl, score: Number(report.overallScore) || null, statusCode: technical.statusCode ?? null, title: title || null, metaDescription: metaDescription || null, titlePixelWidth: getTitlePixelStatus(title).pixelWidth, titlePixelStatus: title ? getTitlePixelStatus(title).status : "Missing", titleGraphemes: graphemeSegments(title).length, metaDescriptionPixelWidth: getMetaDescPixelStatus(metaDescription).pixelWidth, metaDescriptionPixelStatus: metaDescription ? getMetaDescPixelStatus(metaDescription).status : "Missing", metaDescriptionGraphemes: graphemeSegments(metaDescription).length, wordCount: onPage.wordCount ?? null, primaryLanguage: onPage.primaryLanguage ?? null, h1Count: headings.h1Count ?? null, headingIssues: headings.issuesCount ?? null, canonicalUrl: crawlability.canonicalUrl ?? null, internalLinks: crawlability.totalInternalLinksDiscovered ?? null, externalLinks: crawlability.totalExternalLinksDiscovered ?? null, javascriptExtraction: javascriptPages.get(normalizePageUrl(pageUrl)) ?? null, provenance: report.dataProvenance ?? null };
      });
      const issues = completed.flatMap(({ url: pageUrl, report }) => (Array.isArray(report.actionPlan) ? report.actionPlan : []).map((issue) => ({ ...(issue as Record<string, unknown>), url: pageUrl })));
      const scoreRows = pages.flatMap((page) => page.score == null ? [] : [page.score]);
      const averageScore = scoreRows.length ? Number((scoreRows.reduce((sum, value) => sum + value, 0) / scoreRows.length).toFixed(1)) : null;
      const now = new Date().toISOString();
      const summary = { primaryReport: completed[0]?.report ?? null, pageCount: pages.length, discoveryWarnings, javascriptExtraction: auditIncludeJavascript ? { requestedPages: completed.length, extractedPages: javascriptPages.size, actualCostUsd: javascriptActualCost, error: javascriptExtractionError || undefined } : { requested: false } };
      await workspaceDb.siteAudits.add({ id: crypto.randomUUID(), projectId, seedUrl: url, pages, issues, summary, failedUrls, score: averageScore, createdAt: now });
      const notice = `${pages.length} page(s) audited${failedUrls.length ? `; ${failedUrls.length} failed` : ""}${auditIncludeJavascript ? `; JavaScript data extracted for ${javascriptPages.size}/${completed.length} pages` : ""}${extraUrls.length !== sameHostExtras.length ? `; cross-domain extras skipped` : ""}.`;
      setMessage(notice);
      return { pages, issues, failedUrls, summary, discoveryWarnings };
    }
    return {};
  };

  const runDataAction = () => void run(executeModule);
  const openSerpPreview = (keyword: string) => void run(async () => {
    const data = await providerRequest("serp/google/organic/live/advanced", [{ keyword, ...searchLocationPayload(), language_code: languageCode, depth: 10 }]);
    const allRows = safeRows(data);
    const availableFeatures = new Set(allRows.map((row) => String(row.type ?? "")));
    const features = [
      ...(availableFeatures.has("ai_overview") || availableFeatures.has("knowledge_graph_ai_overview_item") ? ["AI Overview"] : []),
      ...(availableFeatures.has("people_also_ask") ? ["People Also Ask"] : []),
      ...(availableFeatures.has("featured_snippet") ? ["Featured snippet"] : []),
    ];
    setSerpPreview({ keyword, rows: allRows.filter((row) => row.type === "organic").slice(0, 10), features });
    return data;
  });
  const checkGoogleAiOverview = async (savedPrompt: AiPrompt) => {
    if (!projectId) throw new Error("Your local project is still loading.");
    const data = await providerRequest("serp/google/organic/live/advanced", [{ keyword: savedPrompt.prompt, ...searchLocationPayload(), language_code: languageCode, depth: 10, load_async_ai_overview: true }]);
    const allRows = safeRows(data);
    const overview = allRows.find((row) => row.type === "ai_overview" || row.type === "knowledge_graph_ai_overview_item");
    const overviewItems = Array.isArray(overview?.items) ? overview.items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item))) : [];
    const text = [overview?.markdown, ...overviewItems.flatMap((item) => [item.text, item.markdown])].filter((value): value is string => typeof value === "string" && Boolean(value.trim())).join("\n");
    const citationRows = [
      ...(Array.isArray(overview?.links) ? overview.links : []),
      ...overviewItems.flatMap((item) => [
        ...(Array.isArray(item.links) ? item.links : []),
        ...(Array.isArray(item.references) ? item.references : []),
      ]),
    ].filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)));
    const citations = [...new Set([
      ...citationRows.map((item) => String(item.url ?? "")),
      ...(text.match(/https?:\/\/[^\s\])}>"']+/g) ?? []),
    ].filter((url) => /^https?:\/\//i.test(url)))];
    const primaryDomain = normalizeDomainTarget(projectContext?.primaryDomain || project?.domain || "");
    const brandName = project?.name && project.name.toLowerCase() !== "default" ? project.name.trim() : primaryDomain.split(".")[0] || "";
    const competitorHosts = [...new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter(Boolean))];
    const lowerText = text.toLowerCase();
    const competitorMentions = competitorHosts.filter((host) => lowerText.includes(host.toLowerCase()) || citations.some((citation) => normalizeDomainTarget(citation) === host));
    const domainCited = Boolean(primaryDomain && citations.some((citation) => {
      const host = normalizeDomainTarget(citation);
      return host === primaryDomain || host.endsWith(`.${primaryDomain}`);
    }));
    const result = { provider: "dataforseo", model: "Google AI Overview", present: Boolean(overview), text, brandMentioned: Boolean(brandName && lowerText.includes(brandName.toLowerCase())), domainCited, competitorMentions, citations };
    const runAt = new Date().toISOString();
    await workspaceDb.aiVisibilityRuns.add({
      id: crypto.randomUUID(), projectId, promptId: savedPrompt.id, prompt: savedPrompt.prompt,
      models: ["Google AI Overview (DataForSEO)"], results: [result], brandMentioned: result.brandMentioned,
      citations, dataProvenance: "measured", runAt,
    });
    return { googleAiOverview: result, checkedAt: runAt };
  };

  if (module === "dashboard") return <DashboardContent projectId={projectId} projectName={project?.name ?? "Default"} domain={project?.domain ?? ""} keywords={keywords} prompts={prompts} runs={runs} audits={audits} gsc={gsc} reports={reports} backlinks={backlinks} rankTrackers={rankTrackers} rankHistory={rankHistory} context={projectContext} />;

  return <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8">
    <header className="space-y-2"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{project?.name ?? "Project"}</p><h1 className="text-3xl font-semibold tracking-tight text-text">{meta.title}</h1><p className="max-w-3xl text-sm leading-relaxed text-text-muted">{meta.description}</p></header>

    {module === "saved-keywords" && <section className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-text">Saved keywords <span className="text-sm font-normal text-text-muted">({keywords.length})</span></h2><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => void run(refreshKeywordMetrics)} disabled={busy || keywords.length === 0 || !settings.dataForSeoKey.trim()}>{busy ? "Refreshing…" : "Refresh metrics (up to 700)"}</Button><Button variant="secondary" onClick={() => downloadText("saved-keywords.json", JSON.stringify(keywords,null,2), "application/json")}>Export JSON</Button><Button variant="secondary" onClick={() => downloadText("saved-keywords.csv", ["keyword,volume,difficulty,intent,cpc,tags", ...keywords.map((row) => [row.keyword,row.volume ?? "",row.difficulty ?? "",row.intent ?? "",row.cpc ?? "",row.tags.join("|")].map((v) => `"${String(v).replaceAll('"','""')}"`).join(","))].join("\n"), "text/csv")}><Download className="mr-2 h-4 w-4" />Export CSV</Button></div></div>
      {keywords.length > 0 && <p className="text-xs text-text-muted">A refresh sends three batched DataForSEO requests for up to 700 keywords: search volume and trends, keyword difficulty, and intent. Check provider pricing before running.</p>}
      <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]"><input className={fieldClass} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Add a keyword to this project" /><input className={fieldClass} value={keywordTagsInput} onChange={(event) => setKeywordTagsInput(event.target.value)} placeholder="Tags: topic:..., intent:..., page:..., priority:..." /><Button onClick={() => void addKeyword(input, { tags: keywordTagsInput.split(",").map((tag) => tag.trim()).filter(Boolean) }).then(() => { setInput(""); setKeywordTagsInput(""); })}><Plus className="mr-2 h-4 w-4" />Save</Button></div>
      {keywords.length === 0 ? <p className="rounded-md bg-canvas p-4 text-sm text-text-muted">No keywords yet. Research a topic and save its results, or add one above.</p> : <SavedKeywordTable rows={keywords} onEditTags={(row) => { const value = window.prompt("Edit comma-separated tags", row.tags.join(", ")); if (value === null) return; const tags = [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))]; void workspaceDb.savedKeywords.update(row.id, { tags, updatedAt: new Date().toISOString() }); }} onTrack={async (row) => { if (!projectId) return; const existing = await workspaceDb.rankTrackers.where("[projectId+keyword+device]").equals([projectId, row.keyword, "desktop"]).first(); if (!existing) await workspaceDb.rankTrackers.add({ id: crypto.randomUUID(), projectId, keyword: row.keyword, device: "desktop", locationCode: selectedMarket.locationCode, locationName: locationName.trim() || undefined, updatedAt: new Date().toISOString() }); setMessage(`${row.keyword} added to rank tracking.`); }} />}
    </section>}

    {module === "context" && <section className={`${cardClass} space-y-4`}>
      <MarketControls countryCode={countryCode} languageCode={languageCode} locationName={locationName} onCountryChange={setProjectCountry} onLanguageChange={setProjectLanguage} onLocationChange={setLocationName} />
      <label className="block space-y-1.5 text-sm font-medium text-text">Primary domain<input className={fieldClass} value={context.primaryDomain} onChange={(e) => setContext({ ...context, primaryDomain: e.target.value })} placeholder="example.com" /></label>
      <div className="grid gap-4 md:grid-cols-2"><label className="space-y-1.5 text-sm font-medium text-text">Business overview<textarea className="min-h-28 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context.businessOverview} onChange={(e) => setContext({ ...context, businessOverview: e.target.value })} placeholder="What does this business do?" /></label><label className="space-y-1.5 text-sm font-medium text-text">Current goal<textarea className="min-h-28 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context.currentGoal} onChange={(e) => setContext({ ...context, currentGoal: e.target.value })} placeholder="What outcome matters most?" /></label></div>
      {["competitorsText","targetPagesText","lockedPagesText","changeLogsText"].map((key) => <label key={key} className="block space-y-1.5 text-sm font-medium text-text">{{competitorsText:"Competitor domains",targetPagesText:"Priority target pages",lockedPagesText:"Locked pages (agents must leave these alone)",changeLogsText:"45-day change log — one entry per line: date | URL | summary | locked until"}[key]}<textarea className="min-h-20 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={context[key as keyof typeof context]} onChange={(e) => setContext({ ...context, [key]: e.target.value })} /></label>)}
      <Button onClick={async () => { if (!projectId) return; const now = new Date().toISOString(); const lines = context.changeLogsText.split(/\n+/).map((line) => line.split("|").map((v) => v.trim())).filter((line) => line.length >= 3); await workspaceDb.projectContext.put({ id: projectId, projectId, businessOverview: context.businessOverview, currentGoal: context.currentGoal, targetCountries: [countryCode], targetLanguages: [languageCode], primaryDomain: context.primaryDomain, competitors: context.competitorsText.split(/\n+/).map((v) => v.trim()).filter(Boolean), targetPages: context.targetPagesText.split(/\n+/).map((v) => v.trim()).filter(Boolean), lockedPages: context.lockedPagesText.split(/\n+/).map((v) => v.trim()).filter(Boolean), changeLogs: lines.map(([date,url,summary,lockedUntil]) => ({ changedAt: date || now, url: url ?? "", summary: summary ?? "", ...(lockedUntil ? { lockedUntil } : {}) })), updatedAt: now }); await workspaceDb.projects.update(projectId, { domain: context.primaryDomain, countryCode, languageCode, updatedAt: now }); setMessage("Project context saved in this browser."); }}><CheckMark />Save project context</Button>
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

    {module === "keyword-research" && output !== null && <section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Keyword ideas</h2>{safeRows(output).length === 0 ? <p className="text-sm text-text-muted">No keyword rows came back. Check the provider response and try a narrower seed.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{["Keyword","Volume","Difficulty","Intent","CPC","12-month trend","Action"].map((label) => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead><tbody>{safeRows(output).map((row, index) => { const nested = row.keyword_data && typeof row.keyword_data === "object" ? row.keyword_data as Record<string, unknown> : {}; const info = row.keyword_info && typeof row.keyword_info === "object" ? row.keyword_info as Record<string, unknown> : (nested.keyword_info && typeof nested.keyword_info === "object" ? nested.keyword_info as Record<string, unknown> : {}); const properties = row.keyword_properties && typeof row.keyword_properties === "object" ? row.keyword_properties as Record<string, unknown> : (nested.keyword_properties && typeof nested.keyword_properties === "object" ? nested.keyword_properties as Record<string, unknown> : {}); const intentInfo = row.search_intent_info && typeof row.search_intent_info === "object" ? row.search_intent_info as Record<string, unknown> : {}; const keyword = String(row.keyword ?? nested.keyword ?? ""); const months = Array.isArray(info.monthly_searches) ? info.monthly_searches.map((month) => Number((month as Record<string, unknown>).search_volume ?? 0)) : []; return <tr key={`${keyword}-${index}`} className="border-b border-border/70"><td className="px-3 py-2 font-medium text-text">{keyword || "—"}</td><td className="px-3 py-2 text-text-muted">{String(info.search_volume ?? row.search_volume ?? "—")}</td><td className="px-3 py-2 text-text-muted">{String(properties.keyword_difficulty ?? row.keyword_difficulty ?? "—")}</td><td className="px-3 py-2 text-text-muted">{String(intentInfo.main_intent ?? row.search_intent ?? "—")}</td><td className="px-3 py-2 text-text-muted">{String(info.cpc ?? row.cpc ?? "—")}</td><td className="px-3 py-2"><TrendSparkline values={months} /></td><td className="px-3 py-2">{keyword && <button className="text-brand hover:underline" onClick={() => openSerpPreview(keyword)}>Live SERP</button>}</td></tr>; })}</tbody></table></div>}</section>}

    {module === "keyword-research" && serpPreview && <section className={`${cardClass} space-y-3`}><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-text">Live SERP · {serpPreview.keyword}</h2><Button variant="secondary" size="sm" onClick={() => setSerpPreview(null)}>Close</Button></div><div className="flex flex-wrap gap-2">{["AI Overview", "People Also Ask", "Featured snippet"].map((feature) => <span key={feature} className={`rounded-full px-2 py-1 text-xs ${serpPreview.features.includes(feature) ? "bg-brand/10 text-brand" : "bg-canvas text-text-muted"}`}>{feature}: {serpPreview.features.includes(feature) ? "present" : "not detected"}</span>)}</div>{serpPreview.rows.length === 0 ? <p className="text-sm text-text-muted">No organic result rows were returned for this query.</p> : <ol className="space-y-2">{serpPreview.rows.map((row, index) => <li key={`${String(row.url ?? row.domain ?? "result")}-${index}`} className="rounded-md bg-canvas p-3"><p className="text-xs text-text-muted">#{String(row.rank_absolute ?? row.rank_group ?? index + 1)}{row.domain ? ` · ${String(row.domain)}` : ""}</p><p className="mt-1 text-sm font-medium text-text">{String(row.title ?? "Untitled result")}</p><p className="mt-1 break-all text-xs text-text-muted">{String(row.url ?? "URL unavailable")}</p></li>)}</ol>}</section>}

    {(module === "keyword-research" || module === "domain-overview" || module === "backlinks" || module === "rank-tracking" || module === "local-seo" || module === "site-audit" || module === "gsc-insights" || module === "prompt-research" || module === "prompt-explorer") && <section className={`${cardClass} space-y-4`}>
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <input className={fieldClass} value={input} onChange={(event) => setInput(event.target.value)} placeholder={module === "keyword-research" ? "Seed topic, e.g. boutique hotel Dhaka" : module === "domain-overview" || module === "backlinks" ? project?.domain || "example.com" : module === "site-audit" ? project?.domain || "https://example.com" : module === "gsc-insights" ? project?.domain || "https://example.com or sc-domain:example.com" : module === "prompt-research" ? "Topic or product category" : module === "prompt-explorer" ? "Ask a customer-style search prompt" : module === "local-seo" ? "Business name + local search phrase" : "Keyword to check"} />
        <Button onClick={runDataAction} disabled={busy || (module === "prompt-explorer" && !input.trim())}>{busy ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" />Working…</> : <><RefreshCw className="mr-2 h-4 w-4" />{module === "keyword-research" ? "Research keywords" : module === "domain-overview" ? "Analyze domain" : module === "backlinks" ? "Check backlinks" : module === "prompt-research" ? "Generate prompts" : module === "prompt-explorer" ? "Run prompt" : module === "gsc-insights" ? "Load queries" : module === "site-audit" ? "Discover + audit pages" : module === "local-seo" ? "Check local results" : "Check ranking"}</>}</Button>
      </div>
      {(module === "keyword-research" || module === "domain-overview" || module === "rank-tracking") && <MarketControls countryCode={countryCode} languageCode={languageCode} locationName={locationName} onCountryChange={setProjectCountry} onLanguageChange={setProjectLanguage} onLocationChange={setLocationName} />}
      {module === "prompt-research" && recentGscQueries.length > 0 && <div className="space-y-2"><p className="text-xs font-medium text-text-muted">Start from a saved GSC query</p><div className="flex flex-wrap gap-2">{recentGscQueries.map((row) => <button key={row.query} onClick={() => setInput(row.query)} className="rounded-full border border-border bg-canvas px-3 py-1.5 text-xs text-text hover:border-brand" title={`${row.clicks} clicks · ${row.impressions} impressions`}>{row.query}</button>)}</div></div>}
      {module === "site-audit" && <div className="space-y-3"><label className="block space-y-1.5 text-sm font-medium text-text">Extra same-site URLs (optional, one per line)<textarea className="min-h-24 w-full rounded-md border border-border bg-canvas p-3 text-sm" value={auditQueueInput} onChange={(event) => setAuditQueueInput(event.target.value)} placeholder="https://example.com/services\nhttps://example.com/about" /></label><label className="flex items-center gap-3 text-sm text-text-muted">Maximum pages<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={auditPageLimit} onChange={(event) => setAuditPageLimit(Number(event.target.value) as 5 | 10 | 25)}><option value={5}>5 pages</option><option value={10}>10 pages</option><option value={25}>25 pages</option></select><span>Auto-discovery follows same-site links; extra URLs from other hosts are skipped.</span></label><label className="flex items-start gap-2 rounded-md border border-border bg-canvas p-3 text-sm text-text"><input className="mt-1" type="checkbox" checked={auditIncludeJavascript} onChange={(event) => setAuditIncludeJavascript(event.target.checked)} /><span><strong className="font-medium">Include JavaScript-rendered page extraction</strong><span className="mt-1 block text-xs leading-relaxed text-text-muted">Uses your DataForSEO key for up to {auditPageLimit} OnPage Instant Pages tasks. JavaScript extraction adds provider charges that vary by account; review pricing before running. No extra provider calls are made while this is off.</span><a className="mt-2 inline-block text-xs text-brand hover:underline" href="https://docs.dataforseo.com/v3/on_page/instant_pages/" target="_blank" rel="noreferrer">DataForSEO OnPage details and pricing</a></span></label></div>}
      {(module === "rank-tracking" || module === "gsc-insights" || module === "local-seo" || module === "prompt-explorer" || module === "prompt-research") && <div className="flex flex-wrap gap-3">
        {module === "rank-tracking" && <label className="flex items-center gap-2 text-sm text-text-muted">Device<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={device} onChange={(e) => setDevice(e.target.value as "desktop" | "mobile")}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select></label>}
        {module === "gsc-insights" && <><label className="flex items-center gap-2 text-sm text-text-muted">Period<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={secondInput || "28"} onChange={(e) => setSecondInput(e.target.value)}><option value="28">Last 28 days</option><option value="90">Last 90 days</option></select></label><label className="flex items-center gap-2 text-sm text-text-muted">Dimension<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={gscDimension} onChange={(e) => setGscDimension(e.target.value as "query" | "page" | "device")}><option value="query">Query</option><option value="page">Page</option><option value="device">Device</option></select></label></>}
        {module === "local-seo" && <><input className={`${fieldClass} max-w-sm`} value={secondInput} onChange={(e) => setSecondInput(e.target.value)} placeholder="Business center: latitude,longitude" /><label className="flex items-center gap-2 text-sm text-text-muted">Grid<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={gridSize} onChange={(e) => setGridSize(Number(e.target.value) as 3 | 5)}><option value={3}>3 × 3</option><option value={5}>5 × 5</option></select></label></>}
        {(module === "prompt-explorer" || module === "prompt-research") && <><label className="flex items-center gap-2 text-sm text-text-muted">Provider<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={provider} onChange={(e) => { const next = e.target.value as "openrouter" | "ollama"; setProvider(next); setModel(next === "openrouter" ? "openai/gpt-4o-mini" : "qwen3.5:9b"); if (comparisonProvider === next) setComparisonProvider("none"); }}><option value="openrouter">OpenRouter</option><option value="ollama">Ollama</option></select></label><input className={`${fieldClass} max-w-sm`} value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model names, comma separated, up to five" placeholder="Model names, comma separated (up to 5)" /><label className="flex items-center gap-2 text-sm text-text-muted">Compare with<select className="h-9 rounded-md border border-border bg-canvas px-2 text-text" value={comparisonProvider} onChange={(e) => { const next = e.target.value as "none" | "openrouter" | "ollama"; setComparisonProvider(next); setComparisonModel(next === "openrouter" ? "openai/gpt-4o-mini" : next === "ollama" ? "qwen3.5:9b" : ""); }}><option value="none">No second provider</option><option value="openrouter" disabled={provider === "openrouter"}>OpenRouter</option><option value="ollama" disabled={provider === "ollama"}>Local Ollama</option></select></label>{comparisonProvider !== "none" && <input className={`${fieldClass} max-w-sm`} value={comparisonModel} onChange={(e) => setComparisonModel(e.target.value)} aria-label="Comparison model names, comma separated, up to five" placeholder="Comparison models (up to 5)" />}</>}
      </div>}
      {(module === "prompt-explorer" || module === "prompt-research") && <p className="text-xs text-text-muted">Runs up to five models for each selected provider. The prompt is sent to each selected provider. Saved project context is {settings.shareProjectContextWithAi ? "included because context sharing is enabled in Settings" : "kept in this browser; turn on context sharing in Settings to include it"}. A selected saved GSC query is part of the prompt sent to the provider.</p>}
      {module === "rank-tracking" && <p className="text-xs text-text-muted">Pre-run estimate: 1 Live Google organic SERP task at depth 10 for {locationName.trim() || selectedMarket.name} · ${((Number(settings.serpLiveTaskPriceUsd) || 0) * 1).toFixed(4)} USD using your saved per-task rate. Extra pages or paid SERP options are not requested. <a className="text-brand hover:underline" href="https://dataforseo.com/pricing/serp" target="_blank" rel="noreferrer">Review pricing</a></p>}
      {module === "domain-overview" && <p className="text-xs text-text-muted">Pre-run estimate: {3 + Math.min(5, new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter((domain) => domain && domain !== normalizeDomainTarget(project?.domain ?? ""))).size)} DataForSEO tasks: domain summary, top pages, and ranked keywords for your domain plus up to five saved competitors.</p>}
      {module === "backlinks" && <p className="text-xs text-text-muted">Pre-run estimate: {6 + Math.min(5, new Set((projectContext?.competitors ?? []).map(normalizeDomainTarget).filter((domain) => domain && domain !== normalizeDomainTarget(project?.domain ?? ""))).size)} DataForSEO tasks: profile, dofollow/nofollow summaries, referring domains, anchor text, broken links, plus up to five competitor requests. Review endpoint pricing before running.</p>}
      {module === "local-seo" && <p className="text-xs text-text-muted">Pre-run estimate: {gridSize * gridSize} Maps tasks (one for each grid point). Exact credits depend on your DataForSEO account and endpoint pricing. Results and coordinates are stored locally.</p>}
      {module === "site-audit" && <p className="text-xs text-text-muted">Crawls up to {auditPageLimit} same-site pages and runs the existing measured audit on each. Findings and page details are saved in this browser project; simulated data is disabled. {auditIncludeJavascript ? "JavaScript rendering is enabled for an additional DataForSEO extraction step." : "JavaScript rendering is off; the audit uses the standard HTML crawl."}</p>}
      {module === "gsc-insights" && <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted"><span>Opportunity views:</span><button className="text-brand hover:underline" onClick={() => setGscRows((rows) => rows.filter((row) => row.position >= 4 && row.position <= 20 && row.impressions >= 100))}>Striking distance</button><button className="text-brand hover:underline" onClick={() => void run(async () => { const rows = await fetchGscRows(["query", "device"]); const groups = new Map<string, typeof rows>(); for (const row of rows) { const key = row.keys[0] ?? ""; groups.set(key, [...(groups.get(key) ?? []), row]); } const gaps = [...groups.entries()].flatMap(([query, values]) => { const mobile = values.find((row) => row.keys[1]?.toLowerCase() === "mobile"); const desktop = values.find((row) => row.keys[1]?.toLowerCase() === "desktop"); if (!mobile || !desktop || mobile.position - desktop.position <= 5) return []; return [{ keys: [query, `mobile trails desktop by ${(mobile.position - desktop.position).toFixed(1)}`], clicks: mobile.clicks + desktop.clicks, impressions: mobile.impressions + desktop.impressions, ctr: (mobile.clicks + desktop.clicks) / Math.max(1, mobile.impressions + desktop.impressions), position: mobile.position }]; }); setGscRows(gaps); return { preset: "Mobile vs desktop gap", rows: gaps }; })}>Mobile vs desktop gap</button><button className="text-brand hover:underline" onClick={() => void run(async () => { const rows = await fetchGscRows(["query", "page"]); const groups = new Map<string, typeof rows>(); for (const row of rows) { const key = row.keys[0] ?? ""; groups.set(key, [...(groups.get(key) ?? []), row]); } const collisions = [...groups.entries()].filter(([, values]) => new Set(values.map((row) => row.keys[1])).size > 1).map(([query, values]) => ({ keys: [query, `${new Set(values.map((row) => row.keys[1])).size} pages`], clicks: values.reduce((sum, row) => sum + row.clicks, 0), impressions: values.reduce((sum, row) => sum + row.impressions, 0), ctr: values.reduce((sum, row) => sum + row.clicks, 0) / Math.max(1, values.reduce((sum, row) => sum + row.impressions, 0)), position: values.reduce((sum, row) => sum + row.position, 0) / values.length })); setGscRows(collisions); return { preset: "Possible cannibalization", rows: collisions }; })}>Possible cannibalization</button></div>}
    </section>}

    {module === "domain-overview" && output !== null && <DomainOverviewResults data={output} />}
    {module === "backlinks" && <BacklinksResults snapshot={backlinks[0]} search={backlinkSearch} setSearch={setBacklinkSearch} lowSpamOnly={backlinkLowSpamOnly} setLowSpamOnly={setBacklinkLowSpamOnly} dofollowOnly={backlinkDofollowOnly} setDofollowOnly={setBacklinkDofollowOnly} />}
    {module === "prompt-explorer" && output !== null && <AiComparisonResults data={output} />}
    {module === "site-audit" && <SiteAuditResults audit={audits[0]} />}
    {module === "site-audit" && <JavascriptAuditResults audit={audits[0]} />}

    {module === "local-seo" && localGrids[0] && <section className={`${cardClass} space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-text">Local map visibility grid</h2><p className="mt-1 text-sm text-text-muted">{localGrids[0].keyword} · {localGrids[0].gridSize} × {localGrids[0].gridSize} · checked {new Date(localGrids[0].checkedAt).toLocaleString()}</p></div><div className="flex gap-3"><Metric label="Top 3 grid coverage" value={`${Math.round(localGrids[0].cells.filter((cell) => cell.rank != null && cell.rank <= 3).length / Math.max(1, localGrids[0].cells.length) * 100)}%`} /><Metric label="Grid share of voice" value={(() => { const listings = localGrids[0].cells.flatMap((cell) => cell.businesses ?? []); const target = project?.name.trim().toLowerCase() ?? ""; const targetAppearances = listings.filter((item) => item.name.toLowerCase() === target).length; return listings.length ? `${Math.round(targetAppearances / listings.length * 100)}%` : "Unavailable"; })()} /></div></div>
      <div className="mx-auto grid max-w-xl gap-2" style={{ gridTemplateColumns: `repeat(${localGrids[0].gridSize}, minmax(0, 1fr))` }} role="group" aria-label="Local search map grid">
        {localGrids[0].cells.map((cell,index) => { const color = cell.rank == null ? "border-border bg-canvas text-text-muted" : cell.rank <= 3 ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700" : cell.rank <= 10 ? "border-amber-500/40 bg-amber-500/15 text-amber-800" : "border-rose-500/40 bg-rose-500/15 text-rose-700"; return <button key={`${cell.lat}-${cell.lng}-${index}`} title={`${cell.rank == null ? "Not found in top 20" : `Rank ${cell.rank}`} · ${cell.lat.toFixed(5)}, ${cell.lng.toFixed(5)}`} onClick={() => setMessage(`${cell.businessName ?? "Target business not found in top 20"} · ${cell.lat.toFixed(5)}, ${cell.lng.toFixed(5)}`)} className={`aspect-square min-h-16 rounded-lg border text-center ${color}`}><span className="block text-lg font-semibold">{cell.rank == null ? "—" : `#${cell.rank}`}</span><span className="text-[10px]">{cell.rank == null ? "Outside top 20" : "Map result"}</span></button>; })}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-text-muted"><span><i className="mr-1 inline-block h-3 w-3 rounded bg-emerald-500/30" />Ranks 1–3</span><span><i className="mr-1 inline-block h-3 w-3 rounded bg-amber-500/30" />Ranks 4–10</span><span><i className="mr-1 inline-block h-3 w-3 rounded bg-rose-500/30" />Ranks 11–20</span><span><i className="mr-1 inline-block h-3 w-3 rounded border border-border" />Not found in top 20</span></div>
    </section>}

    {module === "prompt-tracking" && <PromptTrackingContent prompts={prompts} runs={runs} domain={projectContext?.primaryDomain || project?.domain || ""} competitors={projectContext?.competitors ?? []} onCheckGoogleOverview={(prompt) => void run(() => checkGoogleAiOverview(prompt))} hasDataForSeoKey={Boolean(settings.dataForSeoKey.trim())} overviewEstimate={(Number(settings.serpLiveTaskPriceUsd) || 0) + 0.002} />}

    {module === "rank-tracking" && <section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Tracked keywords</h2>{rankTrackers.length === 0 ? <p className="text-sm text-text-muted">No tracked keywords. Save a keyword and run a SERP check to begin.</p> : <div className="space-y-2">{rankTrackers.map((tracker) => { const history = rankHistory.filter((row) => row.trackerId === tracker.id).sort((a,b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt)); const latest = history.at(-1); const gscPosition = gsc.filter((snapshot) => snapshot.dimensions.includes("query")).flatMap((snapshot) => snapshot.rows).find((row) => row.keys[0]?.toLowerCase() === tracker.keyword.toLowerCase())?.position; const discrepancy = latest?.position != null && gscPosition != null ? Math.abs(latest.position - gscPosition) : null; return <article key={tracker.id} className="rounded-md bg-canvas p-3"><div className="flex flex-wrap items-center justify-between gap-3"><button className="text-left" onClick={() => { setInput(tracker.keyword); setDevice(tracker.device); setLocationName(tracker.locationName ?? ""); }}><span className="text-sm font-medium text-text">{tracker.keyword}</span><span className="ml-2 text-xs capitalize text-text-muted">{tracker.device} · {tracker.locationName || MARKET_OPTIONS.find((market) => market.locationCode === tracker.locationCode)?.name || tracker.locationCode}</span></button><div className="flex items-center gap-3"><RankTrend rows={history} /><span className="text-sm text-text-muted">{latest?.position == null ? "No position" : `#${latest.position}`}<span className="ml-2 text-xs">{latest ? new Date(latest.checkedAt).toLocaleDateString() : ""}</span></span></div></div>{latest?.features.length ? <div className="mt-2 flex flex-wrap gap-1">{latest.features.map((feature) => <span key={feature} className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] text-brand">{feature}</span>)}</div> : null}{discrepancy != null && discrepancy > 5 && <p className="mt-2 text-xs text-amber-700">GSC and live SERP differ by {discrepancy.toFixed(1)} positions (GSC {gscPosition?.toFixed(1)} · live {latest?.position}).</p>}</article>; })}</div>}</section>}

    {module === "gsc-insights" && gscRows.length > 0 && <section className={`${cardClass} space-y-3`}><h2 className="text-lg font-semibold text-text">Search queries</h2><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-border text-xs text-text-muted">{["Query","Clicks","Impressions","CTR","Position"].map((label) => <th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{gscRows.map((row, index) => <tr key={`${row.keys.join("-")}-${index}`} className="border-b border-border/70"><td className="px-3 py-2 text-text">{row.keys.join(" · ")}</td><td className="px-3 py-2 text-text-muted">{row.clicks}</td><td className="px-3 py-2 text-text-muted">{row.impressions}</td><td className="px-3 py-2 text-text-muted">{(row.ctr * 100).toFixed(1)}%</td><td className="px-3 py-2 text-text-muted">{row.position.toFixed(1)}</td></tr>)}</tbody></table></div></section>}

    {module === "saved-keywords" && null}
    {message && <p role="status" className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-text-muted">{message}</p>}
    {output !== null && <section className={`${cardClass} space-y-3`}><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-text">Provider result</h2><Button size="sm" variant="secondary" onClick={() => downloadText(`${module}-result.json`, JSON.stringify(output, null, 2), "application/json")}><Download className="mr-2 h-4 w-4" />Save JSON</Button></div><pre className="max-h-[32rem] overflow-auto rounded-md bg-canvas p-4 text-xs leading-relaxed text-text-muted">{JSON.stringify(output, null, 2)}</pre></section>}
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
    { id: "action", header: "Action", enableSorting: false, cell: (info) => <button className="text-brand hover:underline" onClick={() => void onTrack(info.row.original)}>Track</button> },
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
    ["Tracked keywords · avg. position", `${rankTrackers.length} · ${averagePosition}`, measuredPositions.length ? "Latest saved live SERP checks" : "Run a live SERP check to set a baseline"],
    ["Saved search volume", keywords.reduce((sum, row) => sum + (row.volume ?? 0), 0).toLocaleString(), keywords.some((row) => row.tags.includes("demo")) ? "Includes fictional demo values" : "Provider data only"],
    ["GSC 28-day clicks / impressions", latestGsc28 ? `${clicks.toLocaleString()} / ${impressions.toLocaleString()}` : "— / —", latestGsc28?.dataProvenance === "simulated" ? "DEMO ONLY · fictional data" : latestGsc28 ? "Latest snapshot spanning up to 35 days" : "Connect Search Console to begin"],
    ["AI visibility citation rate", citationRate, runs.some((row) => row.dataProvenance === "simulated") ? "DEMO ONLY · fictional run included" : projectHost ? `${citingRuns} of ${runs.length} saved runs cited this domain` : "Add the project domain to measure citations"],
    ["Backlinks / referring domains", lastBacklinks ? `${backlinkTotal.toLocaleString()} / ${referringDomainTotal.toLocaleString()}` : "—", lastBacklinks?.overview.provenance === "simulated" ? "DEMO ONLY · fictional data" : lastBacklinks ? "Latest saved snapshot" : "Run a domain backlink check"],
    ["Latest audit score", lastAudit?.score == null ? "—" : `${lastAudit.score}/100`, lastAudit?.dataProvenance === "simulated" ? "DEMO ONLY · fictional data" : lastAudit ? new Date(lastAudit.createdAt).toLocaleDateString() : "No saved audit yet"],
  ];
  const activity = [
    ...rankHistory.map((row) => ({ when: row.checkedAt, label: `SERP check saved${rankTrackers.find((tracker) => tracker.id === row.trackerId) ? ` · ${rankTrackers.find((tracker) => tracker.id === row.trackerId)!.keyword}` : ""}` })),
    ...audits.map((row) => ({ when: row.createdAt, label: `Site audit saved · ${row.score ?? "score unavailable"}` })),
    ...reports.map((row) => ({ when: row.createdAt, label: `Report saved · ${row.title}` })),
    ...prompts.map((row) => ({ when: row.createdAt, label: `Prompt saved · ${row.prompt}` })),
    ...keywords.map((row) => ({ when: row.updatedAt, label: `Keyword saved · ${row.keyword}` })),
  ].sort((a, b) => Date.parse(b.when) - Date.parse(a.when)).slice(0, 8);
  return <main className="mx-auto max-w-7xl space-y-7 px-4 py-8 md:px-8"><header className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand">Local project · {projectName}</p><h1 className="text-3xl font-semibold tracking-tight text-text">Dashboard</h1><p className="mt-2 text-sm text-text-muted">Your browser-only workspace overview. Provider-backed numbers appear after you connect a key and run a check.</p></div><Link href="/settings/keys" className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline">Connect data sources <ArrowRight className="h-4 w-4" /></Link></header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{tiles.map(([label,value,hint]) => <article key={label} className={cardClass}><p className="text-sm text-text-muted">{label}</p><p className="mt-3 text-2xl font-semibold text-text">{value}</p><p className="mt-1 text-xs text-text-muted">{hint}</p></article>)}</div>
    <section className={`${cardClass} space-y-4`}><h2 className="text-lg font-semibold text-text">Get started</h2><div className="grid gap-3 md:grid-cols-3"><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/research/keywords"><span className="font-medium text-text">Research keywords</span><span className="mt-1 block text-sm text-text-muted">Discover ideas and save them to this project.</span></Link><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/my-site/site-audit"><span className="font-medium text-text">Run a site audit</span><span className="mt-1 block text-sm text-text-muted">Use SEO-Studio’s crawl and audit checks.</span></Link><Link className="rounded-lg border border-border p-4 hover:border-brand" href="/ai-tools/context"><span className="font-medium text-text">Set project context</span><span className="mt-1 block text-sm text-text-muted">Add goals, competitors, priority pages, and page locks.</span></Link></div></section>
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
  const skills = ["keyword-research", "competitor-analysis", "backlinks", "rank-tracking", "site-audit", "ai-visibility"];
  return <section className={`${cardClass} space-y-5`}><p className="text-sm leading-relaxed text-text-muted">The MCP server runs on your computer and keeps its own project file at <code>~/.seo-studio/local-mcp.json</code>. Replace the repository path below with the folder on this computer. Add the copied server entry to <code>{configPath}</code>.</p><label className="block space-y-1.5 text-sm font-medium text-text">Local SEO-Studio repository path<input className={fieldClass} value={repoPath} onChange={(event) => { setRepoPath(event.target.value); setCopied(false); }} /></label><label className="block space-y-1.5 text-sm font-medium text-text">Agent<select className={fieldClass} value={client} onChange={(event) => setClient(event.target.value)}><option>Claude Code</option><option>Cursor</option><option>Google Antigravity</option></select></label><p className="text-xs text-text-muted">Keep <code>DATAFORSEO_API_KEY</code> and <code>OPENROUTER_API_KEY</code> in the repository’s local <code>.env</code>.</p><pre className="overflow-x-auto rounded-md bg-canvas p-4 text-xs text-text-muted">{config}</pre><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(config).then(() => setCopied(true))}>{copied ? "Copied" : "Copy MCP config"}</Button><div className="space-y-2 border-t border-border pt-4"><h3 className="text-sm font-semibold text-text">Agent skill files</h3><ul className="grid gap-2 sm:grid-cols-2">{skills.map((skill) => <li key={skill} className="flex items-center justify-between rounded-md bg-canvas px-3 py-2 text-sm"><code className="text-text">{skill}</code><span className="text-xs text-emerald-600">Included</span></li>)}</ul></div><div className="flex flex-wrap gap-3"><Link className="text-sm text-brand hover:underline" href="https://docs.anthropic.com/en/docs/claude-code/mcp">Claude Code MCP guide</Link><Link className="text-sm text-brand hover:underline" href="https://docs.cursor.com/context/mcp">Cursor MCP guide</Link><Link className="text-sm text-brand hover:underline" href="https://antigravity.google/docs/mcp/">Google Antigravity MCP guide</Link></div></section>;
}
