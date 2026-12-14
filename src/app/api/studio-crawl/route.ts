import { NextResponse } from "next/server";
import { JSDOM } from "jsdom";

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

function parsePageHtml(html: string, pageUrl: string) {
  const dom = new JSDOM(html, { url: pageUrl });
  const doc = dom.window.document;

  const title = doc.querySelector("title")?.textContent?.trim() ?? "";
  const description =
    doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  const canonical =
    doc.querySelector('link[rel="canonical"]')?.getAttribute("href")?.trim() ?? "";
  const robotsMeta =
    doc.querySelector('meta[name="robots"]')?.getAttribute("content")?.trim() ?? "";
  const viewport =
    doc.querySelector('meta[name="viewport"]')?.getAttribute("content")?.trim() ?? "";
  const lang = doc.documentElement.getAttribute("lang")?.trim() ?? "";
  const charset =
    doc.querySelector("meta[charset]")?.getAttribute("charset")?.trim() ??
    (html.toLowerCase().includes("utf-8") ? "UTF-8" : "");
  const favicon =
    doc.querySelector('link[rel="icon"], link[rel="shortcut icon"]')?.getAttribute("href")?.trim() ?? "";

  const headings: Array<{ level: number; text: string; length: number }> = [];
  doc.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((el) => {
    const level = Number(el.tagName.slice(1));
    const text = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (text) headings.push({ level, text, length: text.length });
  });

  const og: Record<string, string> = {};
  const twitter: Record<string, string> = {};
  doc.querySelectorAll("meta").forEach((m) => {
    const prop = m.getAttribute("property") ?? "";
    const name = m.getAttribute("name") ?? "";
    const content = m.getAttribute("content")?.trim() ?? "";
    if (prop.startsWith("og:") && content) og[prop] = content;
    if (name.startsWith("twitter:") && content) twitter[name] = content;
  });

  const hreflangs: Array<{ lang: string; href: string }> = [];
  doc.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => {
    const hl = el.getAttribute("hreflang")?.trim() ?? "";
    const href = el.getAttribute("href")?.trim() ?? "";
    if (hl && href) hreflangs.push({ lang: hl, href });
  });

  const jsonLdRaw: string[] = [];
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((el) => {
    const txt = el.textContent?.trim();
    if (txt) jsonLdRaw.push(txt);
  });

  const origin = new URL(pageUrl).origin;
  const links: Array<{ href: string; text: string; isInternal: boolean; rel: string }> = [];
  doc.querySelectorAll("a[href]").forEach((a) => {
    const rawHref = a.getAttribute("href")?.trim() ?? "";
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:")) return;
    try {
      const abs = new URL(rawHref, pageUrl).toString();
      links.push({
        href: abs,
        text: a.textContent?.replace(/\s+/g, " ").trim() ?? "",
        isInternal: abs.startsWith(origin),
        rel: a.getAttribute("rel") ?? "",
      });
    } catch {
      // ignore invalid URLs
    }
  });

  const images: Array<{
    src: string;
    alt: string | null;
    width: string | null;
    height: string | null;
    loading: string | null;
  }> = [];
  doc.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src")?.trim() ?? "";
    if (!src) return;
    images.push({
      src: (() => {
        try {
          return new URL(src, pageUrl).toString();
        } catch {
          return src;
        }
      })(),
      alt: img.getAttribute("alt"),
      width: img.getAttribute("width"),
      height: img.getAttribute("height"),
      loading: img.getAttribute("loading"),
    });
  });

  const headScripts = doc.querySelectorAll("head script[src]:not([async]):not([defer])").length;
  const externalStylesheets = doc.querySelectorAll('link[rel="stylesheet"]').length;
  const thirdPartyDomains = new Set<string>();
  doc.querySelectorAll("script[src], link[href]").forEach((el) => {
    const u = el.getAttribute("src") ?? el.getAttribute("href") ?? "";
    try {
      const parsed = new URL(u, pageUrl);
      if (parsed.origin !== origin) thirdPartyDomains.add(parsed.hostname);
    } catch {
      // ignore
    }
  });

  doc.querySelectorAll("script, style, noscript, svg").forEach((el) => el.remove());
  const fullText = doc.body?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const mainEl = doc.querySelector("main, article") ?? doc.body;
  const mainText = mainEl?.textContent?.replace(/\s+/g, " ").trim() ?? "";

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
      headBlockingScripts: headScripts,
      externalStylesheets,
      thirdPartyDomainCount: thirdPartyDomains.size,
    },
    fullText,
    mainText,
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
