import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
  "Cache-Control": "no-cache",
};

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h.endsWith(".local") ||
    h.startsWith("10.") ||
    h.startsWith("192.168.") ||
    h.startsWith("169.254.")
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

async function fetchWithRedirects(startUrl: string, maxHops = 6) {
  const hops: Array<{ hop: number; url: string; status: number; latencyMs: number }> = [];
  let currentUrl = startUrl;
  let finalRes: Response | null = null;
  let totalLatencyMs = 0;

  for (let i = 1; i <= maxHops; i++) {
    const parsed = new URL(currentUrl);
    if (isBlockedHost(parsed.hostname)) {
      throw new Error(`SSRF blocked host: ${parsed.hostname}`);
    }
    const t0 = Date.now();
    const res = await fetch(currentUrl, {
      method: "GET",
      headers: BROWSER_HEADERS,
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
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

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function getAttr(tag: string, attr: string): string {
  const re = new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tag.match(re);
  return decodeHtmlEntities((m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim());
}

function parsePageHtml(html: string, pageUrl: string) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";

  let description = "";
  let robotsMeta = "";
  let viewport = "";
  let charset = html.toLowerCase().includes("utf-8") ? "UTF-8" : "";
  const og: Record<string, string> = {};
  const twitter: Record<string, string> = {};

  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const name = getAttr(tag, "name").toLowerCase();
    const prop = getAttr(tag, "property").toLowerCase();
    const content = getAttr(tag, "content");
    const cs = getAttr(tag, "charset");
    if (cs) charset = cs;
    if (name === "description" && content && !description) description = content;
    if (name === "robots" && content) robotsMeta = content;
    if (name === "viewport" && content) viewport = content;
    if (prop.startsWith("og:") && content) og[prop] = content;
    if (name.startsWith("twitter:") && content) twitter[name] = content;
  }

  let canonical = "";
  let favicon = "";
  const hreflangs: Array<{ lang: string; href: string }> = [];
  let externalStylesheets = 0;

  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, "rel").toLowerCase();
    const href = getAttr(tag, "href");
    if (rel.includes("canonical") && href && !canonical) canonical = href;
    if ((rel === "icon" || rel === "shortcut icon") && href && !favicon) favicon = href;
    if (rel.includes("stylesheet")) externalStylesheets++;
    const hl = getAttr(tag, "hreflang");
    if (rel.includes("alternate") && hl && href) hreflangs.push({ lang: hl, href });
  }

  const htmlTagMatch = html.match(/<html\b[^>]*>/i);
  const lang = htmlTagMatch ? getAttr(htmlTagMatch[0], "lang") : "";

  const headings: Array<{ level: number; text: string; length: number }> = [];
  const headingRe = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(html)) !== null) {
    const text = stripTags(hm[2]);
    if (text) headings.push({ level: Number(hm[1]), text, length: text.length });
  }

  const jsonLdRaw: string[] = [];
  const jsonLdRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jm: RegExpExecArray | null;
  while ((jm = jsonLdRe.exec(html)) !== null) {
    const txt = jm[1].trim();
    if (txt) jsonLdRaw.push(txt);
  }

  const origin = new URL(pageUrl).origin;
  const links: Array<{ href: string; text: string; isInternal: boolean; rel: string }> = [];
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = aRe.exec(html)) !== null) {
    const rawHref = getAttr(am[1], "href");
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) continue;
    try {
      const abs = new URL(rawHref, pageUrl).toString();
      links.push({
        href: abs,
        text: stripTags(am[2]),
        isInternal: abs.startsWith(origin),
        rel: getAttr(am[1], "rel"),
      });
    } catch {
      // ignore invalid URLs
    }
  }

  const images: Array<{
    src: string;
    alt: string | null;
    width: string | null;
    height: string | null;
    loading: string | null;
  }> = [];
  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    const src = getAttr(tag, "src");
    if (!src) continue;
    let absSrc = src;
    try {
      absSrc = new URL(src, pageUrl).toString();
    } catch {
      // keep raw
    }
    const hasAlt = /\balt\s*=/i.test(tag);
    images.push({
      src: absSrc,
      alt: hasAlt ? getAttr(tag, "alt") : null,
      width: getAttr(tag, "width") || null,
      height: getAttr(tag, "height") || null,
      loading: getAttr(tag, "loading") || null,
    });
  }

  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  const headHtml = headMatch?.[1] ?? "";
  const headBlockingScripts = (headHtml.match(/<script\b[^>]*\bsrc\s*=/gi) ?? []).filter(
    (t) => !/\b(async|defer)\b/i.test(t)
  ).length;

  const thirdPartyDomains = new Set<string>();
  const srcOrHref = html.match(/<(?:script|link)\b[^>]*>/gi) ?? [];
  for (const tag of srcOrHref) {
    const u = getAttr(tag, "src") || getAttr(tag, "href");
    if (!u) continue;
    try {
      const parsed = new URL(u, pageUrl);
      if (parsed.origin !== origin) thirdPartyDomains.add(parsed.hostname);
    } catch {
      // ignore
    }
  }

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch?.[1] ?? html;
  const cleanedBody = bodyHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ");
  const fullText = stripTags(cleanedBody);

  return {
    title,
    description,
    canonical,
    robotsMeta,
    viewport,
    lang,
    charset,
    favicon,
    headings,
    og,
    twitter,
    hreflangs,
    jsonLdRaw,
    links,
    images,
    perf: {
      headBlockingScripts,
      externalStylesheets,
      thirdPartyDomainCount: thirdPartyDomains.size,
    },
    fullText,
    mainText: fullText,
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { url?: string };
    if (!body?.url) {
      return NextResponse.json({ error: "Missing url" }, { status: 400 });
    }
    const startUrl = new URL(body.url).toString();
    const { finalRes, finalUrl, hops, totalLatencyMs } = await fetchWithRedirects(startUrl);

    if (!finalRes) {
      return NextResponse.json({ error: "No HTTP response received" }, { status: 502 });
    }

    const html = await finalRes.text();
    const htmlBytes = Buffer.byteLength(html, "utf8");
    const headersObj: Record<string, string> = {};
    finalRes.headers.forEach((v, k) => {
      headersObj[k.toLowerCase()] = v;
    });

    const parsed = parsePageHtml(html, finalUrl);
    const origin = new URL(finalUrl).origin;

    const [robotsRes, llmsRes] = await Promise.all([
      fetch(`${origin}/robots.txt`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5000) }).catch(
        () => null
      ),
      fetch(`${origin}/llms.txt`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5000) }).catch(
        () => null
      ),
    ]);

    const robotsTxt = robotsRes && robotsRes.ok ? await robotsRes.text() : "";
    const llmsTxtFound = Boolean(llmsRes && llmsRes.ok);

    const uniqueLinks = Array.from(new Map(parsed.links.map((l) => [l.href, l])).values()).slice(0, 15);
    const verifiedLinks = await Promise.all(
      uniqueLinks.map(async (l) => {
        try {
          const r = await fetch(l.href, {
            method: "HEAD",
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(4000),
          });
          return { ...l, status: r.status };
        } catch {
          return { ...l, status: 0 };
        }
      })
    );

    const internalTargets = Array.from(
      new Set(parsed.links.filter((l) => l.isInternal && l.href !== finalUrl).map((l) => l.href))
    ).slice(0, 6);

    const internalPages = await Promise.all(
      internalTargets.map(async (u) => {
        const t0 = Date.now();
        try {
          const r = await fetch(u, {
            method: "GET",
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(6000),
          });
          const subHtml = await r.text();
          const sub = parsePageHtml(subHtml, u);
          const wc = sub.fullText ? sub.fullText.split(/\s+/).length : 0;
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
    );

    return NextResponse.json({
      ok: finalRes.ok,
      httpStatus: finalRes.status,
      finalUrl,
      hops,
      totalLatencyMs,
      htmlBytes,
      headers: headersObj,
      parsed,
      robotsTxt,
      llmsTxtFound,
      verifiedLinks,
      internalPages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Crawl failed" },
      { status: 500 }
    );
  }
}
