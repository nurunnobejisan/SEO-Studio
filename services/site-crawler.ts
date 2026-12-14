import { buildSnapshotFromHtml, runAudit } from "../rules/index";
import type { PageAuditRecord } from "./crawl-store";

export interface CrawlOptions {
  maxUrls?: number;
  concurrency?: number;
  userAgent?: string;
  respectRobots?: boolean;
}

export interface HreflangLink {
  lang: string;
  href: string;
}

export interface CrawledNode {
  url: string;
  statusCode: number;
  depth: number;
  canonicalUrl: string | null;
  internalLinks: string[];
  hreflangs: HreflangLink[];
  score: number;
  issues: Array<{ issueId: string; severity: string; provenance?: string }>;
  provenanceSummary: { measured: number; estimated: number; unavailable: number };
}

export interface CrawlGraphAnalysis {
  orphanPages: string[];
  canonicalIssues: Array<{ url: string; canonicalUrl: string; type: "loop" | "chain" | "non_200" }>;
  hreflangErrors: Array<{ url: string; lang: string; targetUrl: string; reason: "missing_return_tag" }>;
}

const PRIVATE_IPV4_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
];

export function isBlockedSsrfUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return true;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return true;
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    return true;
  }
  return PRIVATE_IPV4_PATTERNS.some((re) => re.test(host));
}

export function parseRobotsTxt(text: string): { disallow: string[]; crawlDelayMs: number } {
  const disallow: string[] = [];
  let crawlDelayMs = 0;
  let inStarOrSeo = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(":");
    const key = keyRaw.trim().toLowerCase();
    const val = rest.join(":").trim();
    if (key === "user-agent") {
      inStarOrSeo = val === "*" || val.toLowerCase().includes("seo-studio");
    } else if (inStarOrSeo && key === "disallow" && val) {
      disallow.push(val);
    } else if (inStarOrSeo && key === "crawl-delay") {
      const sec = parseFloat(val);
      if (Number.isFinite(sec) && sec > 0) {
        crawlDelayMs = Math.min(sec * 1000, 5000);
      }
    }
  }
  return { disallow, crawlDelayMs };
}

export function parseSitemapXml(xml: string): { urls: string[]; childSitemaps: string[] } {
  const locs = Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)).map((m) => m[1].trim());
  const isIndex = /<sitemapindex\b/i.test(xml);
  return isIndex ? { urls: [], childSitemaps: locs } : { urls: locs, childSitemaps: [] };
}

export function analyzeCrawlGraph(
  nodes: CrawledNode[],
  sitemapUrls: string[]
): CrawlGraphAnalysis {
  const nodeMap = new Map<string, CrawledNode>();
  const inboundCount = new Map<string, number>();

  for (const n of nodes) {
    nodeMap.set(n.url, n);
    inboundCount.set(n.url, 0);
  }

  for (const n of nodes) {
    for (const target of n.internalLinks) {
      if (inboundCount.has(target)) {
        inboundCount.set(target, (inboundCount.get(target) ?? 0) + 1);
      }
    }
  }

  // 1. Orphan pages: in sitemap, 0 internal inbound links
  const orphanPages: string[] = [];
  for (const sUrl of sitemapUrls) {
    if ((inboundCount.get(sUrl) ?? 0) === 0) {
      orphanPages.push(sUrl);
    }
  }

  // 2. Canonical loops, chains, and non-200 canonicals
  const canonicalIssues: CrawlGraphAnalysis["canonicalIssues"] = [];
  for (const n of nodes) {
    if (!n.canonicalUrl || n.canonicalUrl === n.url) continue;
    const target = nodeMap.get(n.canonicalUrl);
    if (target && target.statusCode >= 400) {
      canonicalIssues.push({ url: n.url, canonicalUrl: n.canonicalUrl, type: "non_200" });
    } else if (target && target.canonicalUrl === n.url) {
      canonicalIssues.push({ url: n.url, canonicalUrl: n.canonicalUrl, type: "loop" });
    } else if (target && target.canonicalUrl && target.canonicalUrl !== target.url) {
      canonicalIssues.push({ url: n.url, canonicalUrl: n.canonicalUrl, type: "chain" });
    }
  }

  // 3. Hreflang reciprocity errors (en, bn, bn-Latn)
  const hreflangErrors: CrawlGraphAnalysis["hreflangErrors"] = [];
  for (const n of nodes) {
    for (const h of n.hreflangs) {
      if (!["en", "bn", "bn-latn"].includes(h.lang.toLowerCase())) continue;
      const target = nodeMap.get(h.href);
      if (!target) continue;
      const hasReturn = target.hreflangs.some((ret) => ret.href === n.url);
      if (!hasReturn) {
        hreflangErrors.push({
          url: n.url,
          lang: h.lang,
          targetUrl: h.href,
          reason: "missing_return_tag",
        });
      }
    }
  }

  return { orphanPages, canonicalIssues, hreflangErrors };
}

function extractLinksAndHreflang(html: string, baseUrl: string): {
  internalLinks: string[];
  hreflangs: HreflangLink[];
} {
  const origin = new URL(baseUrl).origin;
  const internalSet = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    try {
      const resolved = new URL(match[1], baseUrl);
      if (resolved.origin === origin && !isBlockedSsrfUrl(resolved.href)) {
        resolved.hash = "";
        internalSet.add(resolved.href);
      }
    } catch {
      // ignore invalid URLs
    }
  }

  const hreflangs: HreflangLink[] = [];
  for (const match of html.matchAll(/<link\b[^>]*rel=["']alternate["'][^>]*>/gi)) {
    const tag = match[0];
    const langMatch = tag.match(/hreflang=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (langMatch && hrefMatch) {
      try {
        hreflangs.push({
          lang: langMatch[1].trim(),
          href: new URL(hrefMatch[1].trim(), baseUrl).href,
        });
      } catch {
        // ignore invalid hreflang URL
      }
    }
  }

  return { internalLinks: Array.from(internalSet), hreflangs };
}

export async function runBoundedSiteCrawl(
  seedUrl: string,
  options: CrawlOptions = {}
): Promise<{
  runId: string;
  pages: PageAuditRecord[];
  graph: CrawlGraphAnalysis;
  healthScore: number;
}> {
  if (isBlockedSsrfUrl(seedUrl)) {
    throw new Error("SSRF_BLOCKED: Seed URL targets a private, loopback, or unsupported address.");
  }

  const maxUrls = Math.min(Math.max(options.maxUrls ?? 250, 1), 1000);
  const origin = new URL(seedUrl).origin;
  const runId = `crawl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  let disallow: string[] = [];
  if (options.respectRobots !== false) {
    try {
      const robotsRes = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(4000) });
      if (robotsRes.ok) {
        disallow = parseRobotsTxt(await robotsRes.text()).disallow;
      }
    } catch {
      // robots.txt unavailable
    }
  }

  const sitemapUrls: string[] = [];
  try {
    const smRes = await fetch(`${origin}/sitemap.xml`, { signal: AbortSignal.timeout(4000) });
    if (smRes.ok) {
      const parsed = parseSitemapXml(await smRes.text());
      sitemapUrls.push(...parsed.urls.filter((u) => !isBlockedSsrfUrl(u)));
    }
  } catch {
    // sitemap unavailable
  }

  const visited = new Set<string>();
  const queue: Array<{ url: string; depth: number }> = [{ url: seedUrl, depth: 0 }];
  for (const smUrl of sitemapUrls.slice(0, 50)) {
    if (smUrl !== seedUrl) queue.push({ url: smUrl, depth: 1 });
  }

  const nodes: CrawledNode[] = [];
  while (queue.length > 0 && nodes.length < maxUrls) {
    const item = queue.shift()!;
    if (visited.has(item.url) || isBlockedSsrfUrl(item.url)) continue;
    const pathname = new URL(item.url).pathname;
    if (disallow.some((prefix) => pathname.startsWith(prefix))) continue;
    visited.add(item.url);

    try {
      const res = await fetch(item.url, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": options.userAgent ?? "SEO-Studio-Crawler/4.0" },
      });
      const html = await res.text();
      const snapshot = buildSnapshotFromHtml(html, item.url);
      const report = runAudit(snapshot);
      const { internalLinks, hreflangs } = extractLinksAndHreflang(html, item.url);

      const provenanceSummary = { measured: 0, estimated: 0, unavailable: 0 };
      for (const iss of report.issues) {
        const p = iss.provenance ?? "measured";
        provenanceSummary[p]++;
      }

      nodes.push({
        url: item.url,
        statusCode: res.status,
        depth: item.depth,
        canonicalUrl: snapshot.canonical,
        internalLinks,
        hreflangs,
        score: report.summary.score,
        issues: report.issues.map((i) => ({
          issueId: i.issueId,
          severity: i.severity,
          provenance: i.provenance ?? "measured",
        })),
        provenanceSummary,
      });

      for (const nextUrl of internalLinks) {
        if (!visited.has(nextUrl) && nodes.length + queue.length < maxUrls) {
          queue.push({ url: nextUrl, depth: item.depth + 1 });
        }
      }
    } catch {
      nodes.push({
        url: item.url,
        statusCode: 0,
        depth: item.depth,
        canonicalUrl: null,
        internalLinks: [],
        hreflangs: [],
        score: 0,
        issues: [{ issueId: "iss_fetch_failed", severity: "high", provenance: "measured" }],
        provenanceSummary: { measured: 1, estimated: 0, unavailable: 0 },
      });
    }
  }

  const graph = analyzeCrawlGraph(nodes, sitemapUrls);
  const inboundCounts = new Map<string, number>();
  for (const n of nodes) {
    for (const link of n.internalLinks) {
      inboundCounts.set(link, (inboundCounts.get(link) ?? 0) + 1);
    }
  }

  const pages: PageAuditRecord[] = nodes.map((n) => ({
    runId,
    url: n.url,
    canonicalUrl: n.canonicalUrl,
    statusCode: n.statusCode,
    depth: n.depth,
    inboundLinks: inboundCounts.get(n.url) ?? 0,
    outboundLinks: n.internalLinks.length,
    score: n.score,
    issuesJson: n.issues,
    provenanceSummary: n.provenanceSummary,
  }));

  const healthScore =
    pages.length > 0
      ? Math.round((pages.reduce((acc, p) => acc + p.score, 0) / pages.length) * 100) / 100
      : 0;

  return { runId, pages, graph, healthScore };
}
