function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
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

export function parseStudioPageHtml(html: string, pageUrl: string) {
  const titleMatches = Array.from(html.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi));
  let title = "";
  for (const m of titleMatches) {
    const candidate = stripTags(m[1] ?? "");
    if (candidate) {
      title = candidate;
      break;
    }
  }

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
    if ((name === "description" || prop === "description") && content && !description) {
      description = content;
    }
    if (name === "robots" && content) robotsMeta = content;
    if (name === "viewport" && content) viewport = content;
    if (prop.startsWith("og:") && content) og[prop] = content;
    if ((name.startsWith("twitter:") || prop.startsWith("twitter:")) && content) {
      twitter[name || prop] = content;
    }
  }

  if (!title && og["og:title"]) {
    title = og["og:title"];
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
    const text = stripTags(hm[2] ?? "");
    if (text) headings.push({ level: Number(hm[1]), text, length: text.length });
  }

  const jsonLdRaw: string[] = [];
  const jsonLdRe = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jm: RegExpExecArray | null;
  while ((jm = jsonLdRe.exec(html)) !== null) {
    const txt = (jm[1] ?? "").trim();
    if (txt) jsonLdRaw.push(txt);
  }

  const origin = new URL(pageUrl).origin;
  const links: Array<{ href: string; text: string; isInternal: boolean; rel: string }> = [];
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = aRe.exec(html)) !== null) {
    const rawHref = getAttr(am[1] ?? "", "href");
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("javascript:") ||
      rawHref.startsWith("mailto:") ||
      rawHref.startsWith("tel:")
    ) {
      continue;
    }
    try {
      const absUrl = new URL(rawHref, pageUrl);
      if (absUrl.protocol !== "http:" && absUrl.protocol !== "https:") continue;
      const abs = absUrl.toString();
      links.push({
        href: abs,
        text: stripTags(am[2] ?? ""),
        isInternal: absUrl.origin === origin,
        rel: getAttr(am[1] ?? "", "rel"),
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
    const src = getAttr(tag, "src") || getAttr(tag, "data-src");
    if (!src || src.startsWith("data:")) continue;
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
  const headBlockingScripts = (headHtml.match(/<script\b[^>]*\bsrc\s*=[^>]*>/gi) ?? []).filter(
    (t) => !/\b(async|defer)\b/i.test(t) && !/\btype\s*=\s*["']module["']/i.test(t)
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
