import Papa from "papaparse";
import * as XLSX from "xlsx";
import type {
  AiEngineName,
  AiVisibilityPromptRow,
  BacklinkExecutionStatus,
  BacklinkProspectRow,
  CitationDirectoryRow,
  CompetitorKeywordRow,
  CrawlPageRow,
  Ga4GscSummary,
  HospitalityDatasetBundle,
  IngestFileLog,
  SemrushKeywordRow,
  SiteAuditSummary,
} from "./types";

function toNum(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[$,%\s,]/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "n/a") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toBool(raw: unknown): boolean {
  const v = String(raw ?? "").trim().toLowerCase();
  return v === "true" || v === "yes" || v === "1" || v === "cited" || v === "mentioned";
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const exact = keys.find((k) => k.trim().toLowerCase() === cand.toLowerCase());
    if (exact && row[exact] !== undefined && row[exact] !== null) {
      return String(row[exact]).trim();
    }
  }
  for (const cand of candidates) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(cand.toLowerCase()));
    if (partial && row[partial] !== undefined && row[partial] !== null) {
      return String(row[partial]).trim();
    }
  }
  return "";
}

function normalizeAiEngine(raw: string): AiEngineName {
  const lower = raw.toLowerCase();
  if (lower.includes("perplexity")) return "Perplexity";
  if (lower.includes("gemini")) return "Gemini";
  if (lower.includes("overview") || lower.includes("aio") || lower.includes("google")) {
    return "AI Overviews";
  }
  return "ChatGPT";
}

function classifyBacklinkTier(asScore: number): BacklinkProspectRow["tier"] {
  if (asScore >= 40) return "Tier 1 (AS 40+)";
  if (asScore >= 15) return "Tier 2 (AS 15-39)";
  return "Tier 3 (AS 6-14)";
}

export function extractSiteAuditFromPdfBytes(
  bytes: Uint8Array,
  filename: string,
  existing: SiteAuditSummary | null
): SiteAuditSummary {
  // Decode printable ASCII/Latin1 runs including PDF literal strings (...)
  const decoder = new TextDecoder("latin1");
  const raw = decoder.decode(bytes);
  const cleaned = raw
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/[^\x20-\x7E\r\n]+/g, " ");

  const matchNum = (patterns: RegExp[]): number | null => {
    for (const pat of patterns) {
      const m = cleaned.match(pat);
      if (m?.[1]) {
        const val = Number(m[1].replace(/,/g, ""));
        if (Number.isFinite(val)) return val;
      }
    }
    return null;
  };

  const healthScore = matchNum([
    /(?:Site\s+Health|Health\s+Score|Total\s+Score)[^0-9]{0,20}(\d{1,3})\s*%?/i,
    /(\d{1,3})\s*%\s*(?:Site\s+Health|Health\s+Score)/i,
  ]);
  const errors = matchNum([/Errors[^0-9]{0,16}(\d[\d,]*)/i, /(\d[\d,]*)\s+Errors/i]);
  const warnings = matchNum([/Warnings[^0-9]{0,16}(\d[\d,]*)/i, /(\d[\d,]*)\s+Warnings/i]);
  const notices = matchNum([/Notices[^0-9]{0,16}(\d[\d,]*)/i, /(\d[\d,]*)\s+Notices/i]);
  const crawledPages = matchNum([
    /(?:Crawled\s+Pages|Pages\s+Crawled)[^0-9]{0,16}(\d[\d,]*)/i,
  ]);
  const lcpMs = matchNum([/LCP[^0-9]{0,16}(\d[\d,.]*)\s*ms/i]);

  return {
    healthScore: healthScore ?? existing?.healthScore ?? null,
    initialHealthScore: existing?.initialHealthScore ?? healthScore ?? null,
    errors: errors ?? existing?.errors ?? null,
    initialErrors: existing?.initialErrors ?? errors ?? null,
    warnings: warnings ?? existing?.warnings ?? null,
    initialWarnings: existing?.initialWarnings ?? warnings ?? null,
    notices: notices ?? existing?.notices ?? null,
    crawledPages: crawledPages ?? existing?.crawledPages ?? null,
    lcpMs: lcpMs ?? existing?.lcpMs ?? null,
    cls: existing?.cls ?? null,
    inpMs: existing?.inpMs ?? null,
    sourceFile: filename,
  };
}

function parseRowsFromBuffer(filename: string, bytes: Uint8Array): Array<Record<string, unknown>> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const wb = XLSX.read(bytes, { type: "array" });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = wb.Sheets[firstSheetName];
    if (!sheet) return [];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  }
  const text = new TextDecoder("utf-8").decode(bytes);
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  return parsed.data ?? [];
}

export function ingestUniversalFile(
  current: HospitalityDatasetBundle,
  filename: string,
  bytes: Uint8Array,
  opts?: { forceReAuditCrawl?: boolean; isSampleFixture?: boolean }
): { next: HospitalityDatasetBundle; log: IngestFileLog } {
  const now = new Date().toISOString();
  const lowerName = filename.toLowerCase();

  if (lowerName.endsWith(".pdf")) {
    const summary = extractSiteAuditFromPdfBytes(bytes, filename, current.siteAudit);
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "site_audit_pdf",
      rowsAccepted: summary.healthScore !== null || summary.errors !== null ? 1 : 0,
      duplicatesRemoved: 0,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: {
        ...current,
        siteAudit: summary,
        ingestLogs: [log, ...current.ingestLogs],
      },
      log,
    };
  }

  const rows = parseRowsFromBuffer(filename, bytes);
  if (rows.length === 0) {
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "unknown",
      rowsAccepted: 0,
      duplicatesRemoved: 0,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return { next: { ...current, ingestLogs: [log, ...current.ingestLogs] }, log };
  }

  const headers = Object.keys(rows[0] ?? {}).map((h) => h.trim().toLowerCase());
  const hasHeader = (terms: string[]) =>
    terms.some((t) => headers.some((h) => h === t || h.includes(t)));

  // 1. AI Visibility Suite CSV
  if (hasHeader(["prompt", "llm", "ai engine"]) && hasHeader(["engine", "platform", "model", "cited", "mentioned"])) {
    const map = new Map<string, AiVisibilityPromptRow>();
    for (const existing of current.aiPrompts) {
      map.set(`${existing.prompt.toLowerCase()}::${existing.engine}`, existing);
    }
    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const prompt = pickField(r, ["prompt", "query", "question"]);
      if (!prompt) continue;
      const engine = normalizeAiEngine(pickField(r, ["engine", "model", "platform", "llm"]));
      const key = `${prompt.toLowerCase()}::${engine}`;
      if (map.has(key)) dupes += 1;
      else accepted += 1;

      const compRaw = pickField(r, ["competitors", "competitor mentions", "comp mentions"]);
      map.set(key, {
        prompt,
        engine,
        brandMentioned: toBool(pickField(r, ["brand mentioned", "mentioned", "visible"])),
        cited: toBool(pickField(r, ["cited", "has citation", "citation"])),
        citationUrl: pickField(r, ["citation url", "source url", "cited url"]),
        competitorMentions: compRaw
          ? compRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean)
          : [],
        previousBrandMentioned: pickField(r, ["previous mentioned", "prev mentioned"])
          ? toBool(pickField(r, ["previous mentioned", "prev mentioned"]))
          : undefined,
        monthLabel: pickField(r, ["month", "period", "date"]) || "Current",
        sourceFile: filename,
      });
    }
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "ai_visibility_suite",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: { ...current, aiPrompts: Array.from(map.values()), ingestLogs: [log, ...current.ingestLogs] },
      log,
    };
  }

  // 2. Citations / NAP CSV
  if (hasHeader(["directory", "citation"]) && hasHeader(["listed phone", "phone", "listed address", "nap"])) {
    const map = new Map<string, CitationDirectoryRow>();
    for (const c of current.citations) map.set(c.directory.toLowerCase(), c);
    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const directory = pickField(r, ["directory", "platform", "citation source", "source"]);
      if (!directory) continue;
      const key = directory.toLowerCase();
      if (map.has(key)) dupes += 1;
      else accepted += 1;
      map.set(key, {
        directory,
        listedName: pickField(r, ["listed name", "business name", "name"]),
        listedAddress: pickField(r, ["listed address", "address", "street"]),
        listedPhone: pickField(r, ["listed phone", "phone", "telephone"]),
        listedWebsite: pickField(r, ["listed website", "website", "url"]),
        listingUrl: pickField(r, ["listing url", "profile url", "status url"]),
        sourceFile: filename,
      });
    }
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "citations_csv",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: { ...current, citations: Array.from(map.values()), ingestLogs: [log, ...current.ingestLogs] },
      log,
    };
  }

  // 3. Competitors Backlinks / Referring Domains CSV
  if (hasHeader(["authority score", "as", "domain rating"]) && hasHeader(["referring domain", "domain", "root domain"])) {
    const map = new Map<string, BacklinkProspectRow>();
    for (const b of current.backlinks) map.set(b.domain.toLowerCase(), b);
    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const domain = pickField(r, ["referring domain", "root domain", "domain"])
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");
      if (!domain) continue;
      const asScore = toNum(pickField(r, ["authority score", "as", "domain rating"])) ?? 0;
      const compMatchesRaw = pickField(r, ["competitors", "competitor matches", "matches", "source competitor"]);
      const newMatches = compMatchesRaw
        ? compMatchesRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean)
        : [];
      const existing = map.get(domain);
      if (existing) {
        dupes += 1;
        const mergedComps = Array.from(new Set([...existing.competitorMatches, ...newMatches]));
        const bestAs = Math.max(existing.authorityScore, Math.round(asScore));
        map.set(domain, {
          ...existing,
          authorityScore: bestAs,
          tier: classifyBacklinkTier(bestAs),
          competitorMatches: mergedComps,
        });
      } else {
        accepted += 1;
        const statusRaw = pickField(r, ["status", "outreach status"]);
        const validStatuses: BacklinkExecutionStatus[] = ["Completed", "Awaiting", "Declined", "Paid"];
        const status = validStatuses.find((s) => s.toLowerCase() === statusRaw.toLowerCase()) ?? "Awaiting";
        const roundedAs = Math.round(asScore);
        map.set(domain, {
          domain,
          authorityScore: roundedAs,
          backlinksCount: Math.round(toNum(pickField(r, ["backlinks", "links"])) ?? 1),
          competitorMatches: newMatches.length > 0 ? newMatches : ["Comp Set"],
          targetLinked: toBool(pickField(r, ["target linked", "client linked"])),
          category: pickField(r, ["category", "niche", "type"]) || "Hospitality / Travel Media",
          tier: classifyBacklinkTier(roundedAs),
          status,
          contactEmail: pickField(r, ["email", "contact"]) || undefined,
          targetUrl: pickField(r, ["target url", "url"]) || undefined,
          sourceFile: filename,
        });
      }
    }
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "backlinks_csv",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: { ...current, backlinks: Array.from(map.values()), ingestLogs: [log, ...current.ingestLogs] },
      log,
    };
  }

  // 4. Screaming Frog / Site Crawl CSV
  if (
    hasHeader(["status code", "http status"]) &&
    hasHeader(["address", "url"]) &&
    hasHeader(["title 1", "title", "h1-1", "h1", "meta description 1", "canonical"])
  ) {
    const isReAudit =
      Boolean(opts?.forceReAuditCrawl) ||
      lowerName.includes("reaudit") ||
      lowerName.includes("re-audit") ||
      lowerName.includes("postfix");
    const targetList = isReAudit ? current.reAuditPages : current.crawlPages;
    const map = new Map<string, CrawlPageRow>();
    for (const p of targetList) map.set(p.url.toLowerCase(), p);

    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const url = pickField(r, ["address", "url"]);
      if (!url) continue;
      const key = url.toLowerCase();
      if (map.has(key)) dupes += 1;
      else accepted += 1;

      const h1First = pickField(r, ["h1-1", "h1"]);
      const h1Second = pickField(r, ["h1-2"]);
      const h2First = pickField(r, ["h2-1", "h2"]);
      const h3First = pickField(r, ["h3-1", "h3"]);
      const h1s = [h1First, h1Second].filter(Boolean);
      const headings: Array<{ level: number; text: string }> = [
        ...h1s.map((t) => ({ level: 1, text: t })),
        ...(h2First ? [{ level: 2, text: h2First }] : []),
        ...(h3First ? [{ level: 3, text: h3First }] : []),
      ];

      const outlinksRaw = pickField(r, ["outlinks_list", "internal outlinks"]);
      const internalOutlinks = outlinksRaw
        ? outlinksRaw.split(";").map((pair) => {
            const [target = "", anchor = "View Details"] = pair.split("|");
            return { target: target.trim(), anchor: anchor.trim(), isNav: pair.includes("[nav]") };
          }).filter((e) => Boolean(e.target))
        : [];

      const imgRaw = pickField(r, ["images_list", "image src"]);
      const images = imgRaw
        ? imgRaw.split(";").map((item) => {
            const [src = "", alt = "", sizeStr = ""] = item.split("|");
            return {
              src: src.trim(),
              alt: alt.trim(),
              sizeKb: toNum(sizeStr),
            };
          }).filter((img) => Boolean(img.src))
        : [];

      const schemaRaw = pickField(r, ["schema types", "json-ld types", "structured data"]);

      map.set(key, {
        url,
        statusCode: Math.round(toNum(pickField(r, ["status code", "http status"])) ?? 200),
        title: pickField(r, ["title 1", "title"]),
        metaDescription: pickField(r, ["meta description 1", "meta description"]),
        h1s,
        headings,
        wordCount: Math.round(toNum(pickField(r, ["word count", "words"])) ?? 0),
        canonical: pickField(r, ["canonical link element 1", "canonical"]) || url,
        metaRobots: pickField(r, ["meta robots 1", "meta robots"]) || "index, follow",
        inSitemap: pickField(r, ["in sitemap"]) ? toBool(pickField(r, ["in sitemap"])) : true,
        clickDepth: Math.round(toNum(pickField(r, ["crawl depth", "click depth", "depth"])) ?? 1),
        internalInlinks: Math.round(toNum(pickField(r, ["unique inlinks", "inlinks"])) ?? 1),
        internalOutlinks,
        images,
        jsonLdTypes: schemaRaw
          ? schemaRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean)
          : [],
        jsonLdRaw: [],
        bodySample: pickField(r, ["body sample", "copy sample", "excerpt", "meta description 1", "meta description"]),
        isReAudit,
        sourceFile: filename,
      });
    }

    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: isReAudit ? "reaudit_crawl_csv" : "crawl_csv",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: {
        ...current,
        ...(isReAudit
          ? { reAuditPages: Array.from(map.values()) }
          : { crawlPages: Array.from(map.values()) }),
        ingestLogs: [log, ...current.ingestLogs],
      },
      log,
    };
  }

  // 5. Comp Set Keyword Ranking Matrix CSV (has Competitor columns)
  const compCols = Object.keys(rows[0] ?? {}).filter((col) =>
    /^(comp|competitor\s*\d|rival|hotel_comp)/i.test(col.trim())
  );
  if (hasHeader(["keyword"]) && compCols.length > 0) {
    const map = new Map<string, CompetitorKeywordRow>();
    for (const c of current.compsetKeywords) map.set(c.keyword.toLowerCase(), c);
    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const keyword = pickField(r, ["keyword", "query"]);
      if (!keyword) continue;
      const key = keyword.toLowerCase();
      if (map.has(key)) dupes += 1;
      else accepted += 1;

      const competitorRanks: Record<string, number | null> = {};
      for (const col of compCols) {
        const cleanCol = col.replace(/^(comp_|competitor_)/i, "").trim();
        competitorRanks[cleanCol] = toNum(r[col]);
      }

      map.set(key, {
        keyword,
        volume: toNum(pickField(r, ["search volume", "volume", "vol"])),
        targetRank: toNum(pickField(r, ["target rank", "property rank", "position", "current rank"])),
        previousTargetRank: toNum(pickField(r, ["previous rank", "prev rank", "prior position"])),
        competitorRanks,
        sourceFile: filename,
      });
    }
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "semrush_compset",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: {
        ...current,
        compsetKeywords: Array.from(map.values()),
        ingestLogs: [log, ...current.ingestLogs],
      },
      log,
    };
  }

  // 6. SEMrush Organic Positions CSV
  if (hasHeader(["keyword"]) && hasHeader(["volume", "search volume", "position", "current rank", "traffic"])) {
    const map = new Map<string, SemrushKeywordRow>();
    for (const k of current.keywords) map.set(k.keyword.toLowerCase(), k);
    let dupes = 0;
    let accepted = 0;
    for (const r of rows) {
      const keyword = pickField(r, ["keyword", "query"]);
      if (!keyword) continue;
      const key = keyword.toLowerCase();
      const existing = map.get(key);
      if (existing) dupes += 1;
      else accepted += 1;

      const vol = toNum(pickField(r, ["search volume", "volume", "vol"])) ?? existing?.volume ?? null;
      const currRank = toNum(pickField(r, ["position", "current position", "current rank", "rank"])) ?? existing?.currentRank ?? null;
      const prevRank = toNum(pickField(r, ["previous position", "previous rank", "prev rank"])) ?? existing?.previousRank ?? null;
      const baseRank = toNum(pickField(r, ["baseline position", "baseline rank", "initial rank"])) ?? existing?.baselineRank ?? prevRank;
      const yoyRank = toNum(pickField(r, ["yoy position", "yoy rank"])) ?? existing?.yoyRank ?? null;

      map.set(key, {
        keyword,
        volume: vol !== null ? Math.round(vol) : null,
        currentRank: currRank !== null ? Math.round(currRank) : null,
        previousRank: prevRank !== null ? Math.round(prevRank) : null,
        baselineRank: baseRank !== null ? Math.round(baseRank) : null,
        yoyRank: yoyRank !== null ? Math.round(yoyRank) : null,
        url: pickField(r, ["url", "landing page"]) || existing?.url || "",
        traffic: toNum(pickField(r, ["traffic", "est traffic"])) ?? existing?.traffic ?? null,
        previousTraffic: toNum(pickField(r, ["previous traffic", "prev traffic"])) ?? existing?.previousTraffic ?? null,
        cpc: toNum(pickField(r, ["cpc"])) ?? existing?.cpc ?? null,
        kd: toNum(pickField(r, ["keyword difficulty", "kd", "kd %"])) ?? existing?.kd ?? null,
        monthLabel: pickField(r, ["month", "period"]) || "Current",
        sourceFile: filename,
      });
    }
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "semrush_positions",
      rowsAccepted: accepted,
      duplicatesRemoved: dupes,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: { ...current, keywords: Array.from(map.values()), ingestLogs: [log, ...current.ingestLogs] },
      log,
    };
  }

  // 7. GA4 / GSC Performance CSV
  if (hasHeader(["organic sessions", "clicks", "impressions"])) {
    const r = rows[0] ?? {};
    const analytics: Ga4GscSummary = {
      organicSessionsCurrent: toNum(pickField(r, ["organic sessions", "sessions current", "sessions"])),
      organicSessionsPrevious: toNum(pickField(r, ["previous sessions", "sessions previous"])),
      organicSessionsBaseline: toNum(pickField(r, ["baseline sessions", "sessions baseline"])),
      organicRevenueCurrent: toNum(pickField(r, ["organic revenue", "revenue"])),
      gscClicksCurrent: toNum(pickField(r, ["clicks", "gsc clicks"])),
      gscClicksPrevious: toNum(pickField(r, ["previous clicks", "prev clicks"])),
      gscImpressionsCurrent: toNum(pickField(r, ["impressions", "gsc impressions"])),
      gscImpressionsPrevious: toNum(pickField(r, ["previous impressions", "prev impressions"])),
      sourceFile: filename,
    };
    const log: IngestFileLog = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      filename,
      detectedType: "ga4_gsc_csv",
      rowsAccepted: 1,
      duplicatesRemoved: 0,
      ingestedAt: now,
      isSampleFixture: opts?.isSampleFixture,
    };
    return {
      next: { ...current, analytics, ingestLogs: [log, ...current.ingestLogs] },
      log,
    };
  }

  const log: IngestFileLog = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    filename,
    detectedType: "unknown",
    rowsAccepted: 0,
    duplicatesRemoved: 0,
    ingestedAt: now,
    isSampleFixture: opts?.isSampleFixture,
  };
  return { next: { ...current, ingestLogs: [log, ...current.ingestLogs] }, log };
}
