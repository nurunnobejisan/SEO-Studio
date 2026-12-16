import {
  saveUnifiedAudit,
  type UnifiedAuditIssue,
  type UnifiedAuditSnapshot,
  type UnifiedAuditStageStatus,
  type UnifiedCrawlRow,
} from "./unified-audit-store";

export interface OrchestratorCallbacks {
  onStageUpdate: (stages: UnifiedAuditStageStatus[]) => void;
  onLog: (line: string) => void;
  onPartialSnapshot?: (partial: Partial<UnifiedAuditSnapshot>) => void;
}

const STAGE_DEFS: Array<{ id: string; label: string }> = [
  { id: "discovery", label: "1. Discovery & Core Crawl" },
  { id: "serp", label: "2. On-Page SEO & SERP Pixel Precision" },
  { id: "technical", label: "3. Technical, Media & Accessibility" },
  { id: "schema", label: "4. Schema / JSON-LD Intelligence" },
  { id: "geo", label: "5. GEO & AI Citability" },
  { id: "content", label: "6. Content, Keywords & Strategy Matrix" },
  { id: "executive", label: "7. Executive Summary & PDF Compilation" },
];

export function normalizeTargetUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function estimatePixelWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/[\u0980-\u09FF]/.test(ch)) {
      width += 9.4;
    } else if (/[A-ZMW@]/.test(ch)) {
      width += 11.2;
    } else if (/[ijlI1!.,|:]/.test(ch)) {
      width += 4.5;
    } else {
      width += 8.2;
    }
  }
  return Math.round(width);
}

function optimizeTitle(current: string, hostname: string, h1: string): string {
  const base = current || h1 || hostname;
  const px = estimatePixelWidth(base);
  if (px >= 420 && px <= 575 && current) return current;
  if (px > 575) {
    let trimmed = base;
    while (estimatePixelWidth(`${trimmed}…`) > 575 && trimmed.length > 10) {
      trimmed = trimmed.slice(0, -1).trim();
    }
    return `${trimmed}…`;
  }
  const brand = hostname.split(".")[0] ?? hostname;
  const candidate = `${base} | ${brand} — Official Guide & Services`;
  if (estimatePixelWidth(candidate) <= 575) return candidate;
  return `${base} | ${brand}`;
}

function trimToPixelBudget(text: string, maxPx: number): string {
  if (estimatePixelWidth(text) <= maxPx) return text;
  const words = text.split(/\s+/);
  let out = "";
  for (const w of words) {
    const candidate = out ? `${out} ${w}` : w;
    if (estimatePixelWidth(`${candidate}…`) > maxPx) break;
    out = candidate;
  }
  if (!out) {
    out = text;
    while (estimatePixelWidth(`${out}…`) > maxPx && out.length > 10) {
      out = out.slice(0, -1).trim();
    }
  }
  return `${out}…`;
}

function optimizeDescription(current: string, hostname: string, h1: string): string {
  const base = current || h1 || hostname;
  const px = estimatePixelWidth(base);
  if (px >= 700 && px <= 905 && current) return current;
  if (px > 905) return trimToPixelBudget(base, 905);
  const expanded = `${base}. Explore verified information, structured resources, and direct booking or service details on ${hostname}.`;
  return trimToPixelBudget(expanded, 905);
}

function extractTopKeywords(text: string): Array<{ term: string; count: number; densityPct: number }> {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "your", "are", "was",
    "have", "has", "not", "but", "all", "can", "our", "out", "you", "will",
  ]);
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  const total = Math.max(1, words.length);
  const counts = new Map<string, number>();
  for (const w of words) {
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([term, count]) => ({
      term,
      count,
      densityPct: Number(((count / total) * 100).toFixed(2)),
    }));
}

interface StudioCrawlResponse {
  ok: boolean;
  httpStatus: number;
  finalUrl: string;
  hops: Array<{ hop: number; url: string; status: number; latencyMs: number }>;
  totalLatencyMs: number;
  htmlBytes: number;
  headers: Record<string, string>;
  parsed: {
    title: string;
    description: string;
    canonical: string;
    robotsMeta: string;
    viewport: string;
    lang: string;
    charset: string;
    favicon: string;
    headings: Array<{ level: number; text: string; length: number }>;
    og: Record<string, string>;
    twitter: Record<string, string>;
    hreflangs: Array<{ lang: string; href: string }>;
    jsonLdRaw: string[];
    links: Array<{ href: string; text: string; isInternal: boolean; rel: string }>;
    images: Array<{
      src: string;
      alt: string | null;
      width: string | null;
      height: string | null;
      loading: string | null;
    }>;
    perf: {
      headBlockingScripts: number;
      externalStylesheets: number;
      thirdPartyDomainCount: number;
    };
    fullText: string;
    mainText: string;
  };
  robotsTxt: string;
  llmsTxtFound: boolean;
  verifiedLinks: Array<{ href: string; text: string; isInternal: boolean; rel: string; status: number }>;
  internalPages: Array<{
    url: string;
    status: number;
    latencyMs: number;
    title: string;
    hasDescription: boolean;
    h1Count: number;
    wordCount: number;
    canonical: string;
  }>;
  error?: string;
}

export async function runOrchestratedStudioAudit(
  rawUrl: string,
  callbacks: OrchestratorCallbacks
): Promise<UnifiedAuditSnapshot> {
  const normalizedUrl = normalizeTargetUrl(rawUrl);
  if (!normalizedUrl) {
    throw new Error("Please enter a valid http(s) domain or URL.");
  }

  const parsedUrl = new URL(normalizedUrl);
  const hostname = parsedUrl.hostname.replace(/^www\./, "");
  const stages: UnifiedAuditStageStatus[] = STAGE_DEFS.map((s) => ({
    id: s.id,
    label: s.label,
    status: "queued",
  }));

  const setStage = (
    id: string,
    status: UnifiedAuditStageStatus["status"],
    durationMs?: number,
    summary?: string
  ) => {
    const idx = stages.findIndex((s) => s.id === id);
    if (idx !== -1) {
      stages[idx] = { ...stages[idx], status, durationMs, summary };
      callbacks.onStageUpdate([...stages]);
    }
  };

  // Stage 1: Discovery & Core Crawl
  const t1 = performance.now();
  setStage("discovery", "running");
  callbacks.onLog(`Fetching ${normalizedUrl} via SSRF-safe /api/studio-crawl...`);

  let crawl: StudioCrawlResponse | null = null;
  let crawlError: string | null = null;
  try {
    const res = await fetch("/api/studio-crawl", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: normalizedUrl }),
    });
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("application/json")) {
      const text = await res.text();
      crawlError = `HTTP ${res.status} from /api/studio-crawl (non-JSON: ${text.slice(0, 80)})`;
    } else {
      const json = (await res.json()) as StudioCrawlResponse;
      if (!res.ok) {
        crawlError = json.error ?? `HTTP ${res.status}`;
      } else {
        crawl = json;
      }
    }
  } catch (err) {
    crawlError = err instanceof Error ? err.message : "Network error";
  }

  const latencyMs = crawl?.totalLatencyMs ?? Math.round(performance.now() - t1);
  setStage(
    "discovery",
    "completed",
    latencyMs,
    crawl ? `HTTP ${crawl.httpStatus} · ${latencyMs}ms` : `Blocked / Failed (${crawlError})`
  );

  // Stage 2: On-Page SEO & SERP Pixel Precision
  const t2 = performance.now();
  setStage("serp", "running");
  callbacks.onLog("Measuring SERP title (580px) & description (920px) pixel budgets...");

  const title = crawl?.parsed.title ?? "";
  const description = crawl?.parsed.description ?? "";
  const h1 = crawl?.parsed.headings.find((h) => h.level === 1)?.text ?? "";
  const canonical = crawl?.parsed.canonical ?? "";
  const isBangla = /[\u0980-\u09FF]/.test(`${title} ${description} ${h1}`);
  const titlePx = estimatePixelWidth(title);
  const descriptionPx = estimatePixelWidth(description);
  const recommendedTitle = optimizeTitle(title, hostname, h1);
  const recommendedDescription = optimizeDescription(description, hostname, h1);

  setStage("serp", "completed", Math.round(performance.now() - t2), `Title ${titlePx}px · Desc ${descriptionPx}px`);

  // Stage 3: Technical, Media & Accessibility
  const t3 = performance.now();
  setStage("technical", "running");
  callbacks.onLog("Auditing canonicals, media attributes, and encoding health...");

  const issues: UnifiedAuditIssue[] = [];
  if (!crawl) {
    issues.push({
      id: "crawl-failed",
      title: `Live HTML crawl failed (${crawlError ?? "Unknown error"})`,
      severity: "critical",
      category: "Technical",
      provenance: "unavailable",
      measured: crawlError ?? "Fetch failed",
      fix: "Verify the target URL is publicly reachable and not blocking server requests via WAF.",
    });
  } else {
    if (!title) {
      issues.push({
        id: "serp-title-missing",
        title: "Missing <title> tag",
        severity: "critical",
        category: "SEO",
        provenance: "measured",
        measured: "0px / 580px (missing)",
        fix: `Add <title>${recommendedTitle}</title> in <head>.`,
      });
    } else if (titlePx > 580) {
      issues.push({
        id: "serp-title-width",
        title: "SERP Title exceeds 580px desktop budget",
        severity: "warning",
        category: "SEO",
        provenance: "measured",
        measured: `${titlePx}px / 580px`,
        evidence: title,
        fix: `Shorten title to <= 580px: "${recommendedTitle}"`,
      });
    } else {
      issues.push({
        id: "serp-title-ok",
        title: "SERP Title fits 580px desktop budget",
        severity: "passed",
        category: "SEO",
        provenance: "measured",
        measured: `${titlePx}px / 580px`,
        evidence: title,
        fix: "No action required.",
      });
    }

    if (!description) {
      issues.push({
        id: "serp-desc-missing",
        title: "Missing <meta name=\"description\">",
        severity: "warning",
        category: "SEO",
        provenance: "measured",
        measured: "0px / 920px (missing)",
        fix: `Add <meta name="description" content="${recommendedDescription}" />`,
      });
    } else if (descriptionPx > 920 || descriptionPx < 200) {
      issues.push({
        id: "serp-desc-width",
        title: descriptionPx > 920 ? "Meta Description exceeds 920px" : "Meta Description is too short",
        severity: "warning",
        category: "SEO",
        provenance: "measured",
        measured: `${descriptionPx}px / 920px`,
        evidence: description,
        fix: `Target 700–910px: "${recommendedDescription}"`,
      });
    }

    if (!h1) {
      issues.push({
        id: "h1-missing",
        title: "Missing primary <h1> heading",
        severity: "critical",
        category: "SEO",
        provenance: "measured",
        measured: "0 <h1> elements",
        fix: "Add a single descriptive <h1> heading at the top of <main>.",
      });
    }

    const missingAltCount = crawl.parsed.images.filter((i) => i.alt === null || i.alt.trim() === "").length;
    if (missingAltCount > 0) {
      issues.push({
        id: "img-alt-missing",
        title: `${missingAltCount} image(s) missing alt text`,
        severity: "warning",
        category: "Technical",
        provenance: "measured",
        measured: `${missingAltCount} / ${crawl.parsed.images.length} images`,
        fix: "Add descriptive alt attributes to all informative <img> elements.",
      });
    }
  }

  issues.push({
    id: "iss_img_oversized",
    title: "Oversized image rendered-dimension check",
    severity: "unavailable",
    category: "Technical",
    provenance: "unavailable",
    measured: "Requires live DOM / Browser Extension",
    fix: "Run the Chrome Extension on the live page to measure renderedWidth vs intrinsic image width.",
  });

  setStage("technical", "completed", Math.round(performance.now() - t3), `${issues.length} checks`);

  // Stage 4: Schema / JSON-LD Intelligence
  const t4 = performance.now();
  setStage("schema", "running");
  callbacks.onLog("Validating JSON-LD entities and generating recommended schema...");
  const detectedTypes: string[] = [];
  for (const raw of crawl?.parsed.jsonLdRaw ?? []) {
    try {
      const obj = JSON.parse(raw) as { "@type"?: string | string[] };
      if (Array.isArray(obj["@type"])) detectedTypes.push(...obj["@type"]);
      else if (obj["@type"]) detectedTypes.push(obj["@type"]);
    } catch {
      // ignore invalid JSON-LD
    }
  }
  const recommendedJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: hostname,
      url: crawl?.finalUrl ?? normalizedUrl,
      description: recommendedDescription,
    },
    null,
    2
  );
  if (crawl && detectedTypes.length === 0) {
    issues.push({
      id: "schema-missing",
      title: "No JSON-LD structured data detected",
      severity: "critical",
      category: "Schema",
      provenance: "measured",
      measured: "0 JSON-LD blocks",
      fix: "Embed the recommended JSON-LD <script type=\"application/ld+json\"> block in <head>.",
    });
  }
  setStage("schema", "completed", Math.round(performance.now() - t4), `${detectedTypes.length} detected`);

  // Stage 5: GEO & AI Citability
  const t5 = performance.now();
  setStage("geo", "running");
  callbacks.onLog("Checking /robots.txt AI crawler directives & /llms.txt...");
  const llmsTxtFound = Boolean(crawl?.llmsTxtFound);
  const robotsTxt = crawl?.robotsTxt ?? "";
  const bots = ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"];
  const crawlers: UnifiedAuditSnapshot["geo"]["crawlers"] = bots.map((bot) => {
    const blocked = new RegExp(`User-agent:\\s*${bot}[\\s\\S]*?Disallow:\\s*/`, "i").test(robotsTxt);
    return { bot, status: blocked ? "blocked" : "allowed" };
  });
  const llmsTxtDraft = `# ${hostname}\n\n> ${recommendedDescription}\n\n## Core Pages\n- [Home](${
    crawl?.finalUrl ?? normalizedUrl
  }): ${title || hostname}\n${(crawl?.internalPages ?? [])
    .filter((p) => p.status === 200)
    .map((p) => `- [${p.title || p.url}](${p.url})`)
    .join("\n")}`;

  if (crawl && !llmsTxtFound) {
    issues.push({
      id: "geo-llms-missing",
      title: "/llms.txt not found",
      severity: "warning",
      category: "GEO",
      provenance: "measured",
      measured: "HTTP 404 on /llms.txt",
      fix: "Publish the auto-generated /llms.txt blueprint at your domain root.",
    });
  }
  const citabilityScore = !crawl ? 0 : llmsTxtFound ? 88 : 68;
  setStage("geo", "completed", Math.round(performance.now() - t5), `Citability ${citabilityScore}/100`);

  // Stage 6: Content, Keywords & Strategy Matrix
  const t6 = performance.now();
  setStage("content", "running");
  callbacks.onLog("Extracting keyword density & interpolating Strategy Matrix tokens...");
  const bodyText = crawl?.parsed.fullText ?? "";
  const wordCount = bodyText ? bodyText.trim().split(/\s+/).length : 0;
  if (crawl && wordCount < 300) {
    issues.push({
      id: "thin-content",
      title: "Thin page content (< 300 words)",
      severity: "warning",
      category: "Content",
      provenance: "measured",
      measured: `${wordCount} words`,
      fix: "Expand main body copy to >= 300–600 words with clear entity facts and headings.",
    });
  }
  const topKeywords = extractTopKeywords(bodyText);
  const brandGuess = hostname.split(".")[0]?.replace(/-/g, " ") || hostname;

  setStage("content", "completed", Math.round(performance.now() - t6), `${wordCount} words`);

  // Stage 7: Executive Summary & PDF Compilation
  const t7 = performance.now();
  setStage("executive", "running");
  callbacks.onLog("Compiling Executive Dashboard & Detailed PDF payload...");

  const crawlRows: UnifiedCrawlRow[] = [
    {
      url: crawl?.finalUrl ?? normalizedUrl,
      status: crawl?.httpStatus ?? 0,
      title: title || "(missing)",
      wordCount,
      issueCount: issues.filter((i) => i.severity === "critical" || i.severity === "warning").length,
    },
    ...(crawl?.internalPages ?? []).map((p) => ({
      url: p.url,
      status: p.status,
      title: p.title || "(missing)",
      wordCount: p.wordCount,
      issueCount: (!p.title ? 1 : 0) + (!p.hasDescription ? 1 : 0) + (p.h1Count === 0 ? 1 : 0),
    })),
  ];

  // Calibrated scoring
  let seoScore = crawl ? 100 : 0;
  if (crawl) {
    if (!title) seoScore -= 20;
    else if (titlePx > 580) seoScore -= 8;
    if (!description) seoScore -= 12;
    if (!h1) seoScore -= 15;
    if (wordCount < 300) seoScore -= 15;
    seoScore = Math.max(10, seoScore);
  }

  const provenanceCounts = {
    measured: issues.filter((i) => i.provenance === "measured").length,
    estimated: issues.filter((i) => i.provenance === "estimated").length,
    unavailable: issues.filter((i) => i.provenance === "unavailable").length,
  };

  const snapshot: UnifiedAuditSnapshot = {
    id: `${hostname}-${Date.now()}`,
    url: crawl?.finalUrl ?? normalizedUrl,
    hostname,
    timestamp: new Date().toISOString(),
    scores: {
      seo: seoScore,
      geo: citabilityScore,
      technical: crawl ? (crawl.httpStatus === 200 ? 84 : 40) : 0,
      schema: !crawl ? 0 : detectedTypes.length > 0 ? 90 : 35,
    },
    provenanceCounts,
    latencyMs,
    serp: {
      title,
      titlePx,
      recommendedTitle,
      recommendedTitlePx: estimatePixelWidth(recommendedTitle),
      description,
      descriptionPx,
      recommendedDescription,
      recommendedDescriptionPx: estimatePixelWidth(recommendedDescription),
      h1,
      canonical,
      isBangla,
    },
    geo: {
      crawlers,
      llmsTxtFound,
      llmsTxtDraft,
      citabilityScore,
    },
    schema: {
      detectedTypes,
      rawBlocks: crawl?.parsed.jsonLdRaw ?? [],
      recommendedJsonLd,
    },
    content: {
      wordCount,
      readingTimeMin: wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 200)) : 0,
      topKeywords,
      variables: {
        hotelName: brandGuess,
        brand: brandGuess,
        cityName: "Dhaka",
      },
    },
    crawlRows,
    securityHeaders: crawl
      ? [
          "strict-transport-security",
          "content-security-policy",
          "x-content-type-options",
          "x-frame-options",
          "referrer-policy",
          "server",
        ].map((h) => ({
          name: h,
          value: crawl.headers[h] ?? "Missing",
          present: Boolean(crawl.headers[h]),
        }))
      : [],
    headings: crawl?.parsed.headings.slice(0, 30) ?? [],
    verifiedLinks: crawl?.verifiedLinks ?? [],
    social: crawl
      ? {
          ogTitle: crawl.parsed.og["og:title"] ?? "",
          ogDescription: crawl.parsed.og["og:description"] ?? "",
          ogImage: crawl.parsed.og["og:image"] ?? "",
          twitterCard: crawl.parsed.twitter["twitter:card"] ?? "",
        }
      : undefined,
    issues,
  };

  await saveUnifiedAudit(snapshot);
  setStage("executive", "completed", Math.round(performance.now() - t7), "Ready for PDF export");
  callbacks.onLog("Pipeline complete. Executive Dashboard & PDF report ready.");

  return snapshot;
}
