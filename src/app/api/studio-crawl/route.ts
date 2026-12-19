import dns from "node:dns/promises";
import { NextResponse } from "next/server";
import {
  isBlockedAuditHost,
  isDisallowedBinaryContentType,
  validatePublicAuditUrl,
} from "@/lib/security/crawl-validator";
import { parseStudioPageHtml } from "@/lib/studio-html-parser";
import { analyzeRobotsTxt } from "@/core/v5/robots-llms-analyzer";

export const dynamic = "force-dynamic";

const MAX_HTML_BYTES = 2_500_000;
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 50;
const CRAWL_CACHE = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
const RATE_LIMIT_BUCKETS = new Map<string, { count: number; resetAt: number }>();

function checkIpRateLimit(req: Request, maxPerMin = 30): { allowed: boolean; retryAfterSec: number } {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  const ip = fwd.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  const entry = RATE_LIMIT_BUCKETS.get(ip);
  if (!entry || entry.resetAt <= now) {
    RATE_LIMIT_BUCKETS.set(ip, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxPerMin) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
  "Cache-Control": "no-cache",
};

async function readBoundedText(res: Response, maxBytes = MAX_HTML_BYTES): Promise<string> {
  if (!res.body) {
    const raw = await res.text();
    return raw.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (value.byteLength > remaining) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function fetchWithRedirects(startUrl: string, maxHops = 6) {
  const hops: Array<{ hop: number; url: string; status: number; latencyMs: number }> = [];
  let currentUrl = startUrl;
  let finalRes: Response | null = null;
  let totalLatencyMs = 0;

  for (let i = 1; i <= maxHops; i++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error(`Unsupported redirect protocol: ${parsed.protocol}`);
    }
    if (isBlockedAuditHost(parsed.hostname)) {
      throw new Error(`Blocked non-public redirect host: ${parsed.hostname}`);
    }
    const t0 = Date.now();
    const res = await fetch(currentUrl, {
      method: "GET",
      headers: BROWSER_HEADERS,
      redirect: "manual",
      signal: AbortSignal.timeout(9500),
    });
    const hopLatency = Date.now() - t0;
    totalLatencyMs += hopLatency;
    hops.push({ hop: i, url: currentUrl, status: res.status, latencyMs: hopLatency });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        finalRes = res;
        break;
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    finalRes = res;
    break;
  }

  return { finalRes, finalUrl: currentUrl, hops, totalLatencyMs };
}

export async function POST(req: Request) {
  try {
    const rate = checkIpRateLimit(req, 30);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Please wait before retrying." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }
    const body = (await req.json().catch(() => null)) as {
      url?: string;
      includeHtml?: boolean;
    } | null;

    const validation = validatePublicAuditUrl(body?.url ?? "");
    if (!validation.ok) {
      return NextResponse.json({ ok: false, error: validation.reason }, { status: 400 });
    }

    const cacheKey = `${validation.normalizedUrl}::${Boolean(body?.includeHtml)}`;
    const cached = CRAWL_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({ ...cached.payload, cached: true });
    }

    const { finalRes, finalUrl, hops, totalLatencyMs } = await fetchWithRedirects(
      validation.normalizedUrl
    );

    if (!finalRes) {
      return NextResponse.json(
        { ok: false, error: "No HTTP response received from target host." },
        { status: 502 }
      );
    }

    const contentType = finalRes.headers.get("content-type") ?? "";
    if (isDisallowedBinaryContentType(contentType)) {
      return NextResponse.json(
        {
          ok: false,
          error: `Target URL returned binary content (${contentType.split(";")[0]}) instead of an HTML page.`,
        },
        { status: 422 }
      );
    }

    const html = await readBoundedText(finalRes, MAX_HTML_BYTES);
    const htmlBytes = Buffer.byteLength(html, "utf8");
    const headersObj: Record<string, string> = {};
    finalRes.headers.forEach((v, k) => {
      headersObj[k.toLowerCase()] = v;
    });

    const parsed = parseStudioPageHtml(html, finalUrl);
    const origin = new URL(finalUrl).origin;

    const safeSubLinks = Array.from(
      new Map(
        parsed.links
          .filter((l) => {
            try {
              return !isBlockedAuditHost(new URL(l.href).hostname);
            } catch {
              return false;
            }
          })
          .map((l) => [l.href, l])
      ).values()
    ).slice(0, 10);

    const internalTargets = Array.from(
      new Set(
        parsed.links
          .filter((l) => {
            if (!l.isInternal || l.href === finalUrl) return false;
            try {
              return !isBlockedAuditHost(new URL(l.href).hostname);
            } catch {
              return false;
            }
          })
          .map((l) => l.href)
      )
    ).slice(0, 4);

    const finalHost = new URL(finalUrl).hostname;
    const dnsLookup = Promise.race([
      Promise.allSettled([
        dns.resolve4(finalHost),
        dns.resolveMx(finalHost),
        dns.resolveTxt(finalHost),
      ]),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);

    const [robotsRes, llmsRes, sitemapRes, verifiedLinks, internalPages, dnsResults] = await Promise.all([
      fetch(`${origin}/robots.txt`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(3500),
      }).catch(() => null),
      fetch(`${origin}/llms.txt`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(3500),
      }).catch(() => null),
      fetch(`${origin}/sitemap.xml`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(3500),
      }).catch(() => null),
      Promise.all(
        safeSubLinks.map(async (l) => {
          try {
            const r = await fetch(l.href, {
              method: "HEAD",
              headers: BROWSER_HEADERS,
              redirect: "manual",
              signal: AbortSignal.timeout(2500),
            });
            return { ...l, status: r.status };
          } catch {
            return { ...l, status: 0 };
          }
        })
      ),
      Promise.all(
        internalTargets.map(async (u) => {
          const t0 = Date.now();
          try {
            const r = await fetch(u, {
              method: "GET",
              headers: BROWSER_HEADERS,
              redirect: "follow",
              signal: AbortSignal.timeout(3500),
            });
            const ct = r.headers.get("content-type") ?? "";
            if (isDisallowedBinaryContentType(ct)) {
              return {
                url: u,
                status: r.status,
                latencyMs: Date.now() - t0,
                title: "",
                hasDescription: false,
                h1Count: 0,
                wordCount: 0,
                canonical: "",
              };
            }
            const subHtml = await readBoundedText(r, 600_000);
            const sub = parseStudioPageHtml(subHtml, u);
            const wc = sub.fullText ? sub.fullText.split(/\s+/).filter(Boolean).length : 0;
            return {
              url: u,
              status: r.status,
              latencyMs: Date.now() - t0,
              title: sub.title,
              hasDescription: Boolean(sub.description),
              h1Count: sub.headings.filter((h) => h.level === 1).length,
              wordCount: wc,
              canonical: sub.canonical,
            };
          } catch {
            return {
              url: u,
              status: 0,
              latencyMs: Date.now() - t0,
              title: "",
              hasDescription: false,
              h1Count: 0,
              wordCount: 0,
              canonical: "",
            };
          }
        })
      ),
      dnsLookup,
    ]);

    const dnsSummary = Array.isArray(dnsResults)
      ? {
          ipCount: dnsResults[0]?.status === "fulfilled" ? dnsResults[0].value.length : 0,
          hasMx: dnsResults[1]?.status === "fulfilled" && dnsResults[1].value.length > 0,
          hasSpf:
            dnsResults[2]?.status === "fulfilled" &&
            dnsResults[2].value.some((chunks) => chunks.join("").toLowerCase().includes("v=spf1")),
        }
      : null;

    const brokenLinks = verifiedLinks.filter((l) => l.status === 0 || l.status >= 400);
    const redirectLinks = verifiedLinks.filter((l) => l.status >= 300 && l.status < 400);
    const linkSummary = {
      checkedCount: verifiedLinks.length,
      brokenCount: brokenLinks.length,
      redirectCount: redirectLinks.length,
      brokenUrls: brokenLinks.slice(0, 5).map((l) => ({ href: l.href, status: l.status })),
    };

    const performanceSummary = {
      ttfbMs: hops[0]?.latencyMs ?? totalLatencyMs,
      isHttps: finalUrl.startsWith("https://"),
      redirectCount: Math.max(0, hops.length - 1),
      htmlKb: Math.round((htmlBytes / 1024) * 10) / 10,
    };

    const robotsTxt = robotsRes && robotsRes.ok ? await readBoundedText(robotsRes, 100_000) : "";
    const llmsTxtFound = Boolean(llmsRes && llmsRes.ok);
    const aiCrawlerSummary = robotsTxt ? analyzeRobotsTxt(robotsTxt) : null;
    const sitemapXml = sitemapRes && sitemapRes.ok ? await readBoundedText(sitemapRes, 250_000) : "";
    const sitemapXmlFound = Boolean(sitemapXml && /<(urlset|sitemapindex)/i.test(sitemapXml));
    const sitemapUrlCount = sitemapXmlFound ? (sitemapXml.match(/<loc>/gi) ?? []).length : 0;

    const detectedSchemaTypes = new Set<string>();
    let invalidJsonLdCount = 0;
    for (const rawBlock of parsed.jsonLdRaw) {
      try {
        const doc = JSON.parse(rawBlock) as Record<string, unknown>;
        const collectTypes = (node: unknown) => {
          if (!node || typeof node !== "object") return;
          const rec = node as Record<string, unknown>;
          if (typeof rec["@type"] === "string") detectedSchemaTypes.add(rec["@type"]);
          else if (Array.isArray(rec["@type"])) {
            for (const t of rec["@type"]) if (typeof t === "string") detectedSchemaTypes.add(t);
          }
          if (Array.isArray(rec["@graph"])) {
            for (const item of rec["@graph"]) collectTypes(item);
          }
        };
        collectTypes(doc);
      } catch {
        invalidJsonLdCount += 1;
      }
    }
    let canonicalStatus: "missing" | "self" | "cross-domain" | "alternate-path" = "missing";
    if (parsed.canonical) {
      try {
        const canonUrl = new URL(parsed.canonical, finalUrl);
        const finalParsed = new URL(finalUrl);
        if (canonUrl.hostname !== finalParsed.hostname) canonicalStatus = "cross-domain";
        else if (canonUrl.pathname.replace(/\/+$/, "") === finalParsed.pathname.replace(/\/+$/, "")) canonicalStatus = "self";
        else canonicalStatus = "alternate-path";
      } catch {
        canonicalStatus = "alternate-path";
      }
    }
    const canonicalSummary = {
      canonicalUrl: parsed.canonical || null,
      status: canonicalStatus,
      hreflangCount: parsed.hreflangs.length,
      hasXDefault: parsed.hreflangs.some((h) => h.lang.toLowerCase() === "x-default"),
    };

    const socialMetaSummary = {
      hasOgTitle: Boolean(parsed.og["og:title"]),
      hasOgDescription: Boolean(parsed.og["og:description"]),
      hasOgImage: Boolean(parsed.og["og:image"]),
      hasTwitterCard: Boolean(parsed.twitter["twitter:card"]),
      hasTwitterImage: Boolean(parsed.twitter["twitter:image"]),
    };

    const schemaSummary = {
      blockCount: parsed.jsonLdRaw.length,
      invalidBlockCount: invalidJsonLdCount,
      detectedTypes: Array.from(detectedSchemaTypes),
    };

    const securityHeaders = {
      hsts: Boolean(headersObj["strict-transport-security"]),
      xFrameOptions: headersObj["x-frame-options"] ?? null,
      cspPresent: Boolean(headersObj["content-security-policy"]),
      compression: headersObj["content-encoding"] ?? null,
      cacheControl: headersObj["cache-control"] ?? null,
    };

    const payload = {
      ok: finalRes.ok,
      httpStatus: finalRes.status,
      finalUrl,
      hops,
      totalLatencyMs,
      htmlBytes,
      headers: headersObj,
      securityHeaders,
      parsed,
      robotsTxt,
      llmsTxtFound,
      aiCrawlerSummary,
      sitemapXmlFound,
      sitemapUrlCount,
      schemaSummary,
      canonicalSummary,
      socialMetaSummary,
      dnsSummary,
      performanceSummary,
      linkSummary,
      verifiedLinks,
      internalPages,
      ...(body?.includeHtml ? { html: html.slice(0, 250_000) } : {}),
    };

    if (finalRes.ok) {
      if (CRAWL_CACHE.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = CRAWL_CACHE.keys().next().value;
        if (oldestKey) CRAWL_CACHE.delete(oldestKey);
      }
      CRAWL_CACHE.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    }

    return NextResponse.json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Crawl failed";
    const status = msg.includes("timeout") || msg.includes("aborted") ? 504 : 502;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
