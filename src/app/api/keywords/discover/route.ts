import { NextResponse } from "next/server";
import { UrlValidationError, canonicalHost, normalizeCrawlUrl } from "@/core/crawler/url";
import { safeFetch, readTextCapped, EgressBlockedError } from "@/lib/security/egress";
import {
  extractPageFields,
  discoverKeywords,
  MAX_DISCOVERY_PAGES,
  type DiscoveryPage,
} from "@/lib/keywords/discovery";
import { discoverRequestSchema } from "@/lib/keywords/schemas";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_HTML_BYTES = 1_000_000;
const MAX_LINKS_PER_PAGE = 80;
const REQUEST_TIMEOUT_MS = 8_000;
const USER_AGENT = "SeoStudioKeywordDiscovery/1.0 (deterministic, self-hosted)";

function linksFromHtml(html: string): string[] {
  const links: string[] = [];
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["']/gi)) {
    links.push(match[1] ?? "");
    if (links.length >= MAX_LINKS_PER_PAGE) break;
  }
  return links;
}

/** Self-hosted crawl: SSRF-safe fetch, same host only, bounded pages and bytes. */
export async function POST(req: Request) {
  const parsed = discoverRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid discovery request.", issues: parsed.error.issues }, { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } });
  }

  const maxPages = Math.min(parsed.data.maxPages ?? MAX_DISCOVERY_PAGES, MAX_DISCOVERY_PAGES);
  const startUrl = parsed.data.url.trim();
  const warnings: string[] = [];
  const visited = new Set<string>();
  const pages: DiscoveryPage[] = [];

  try {
    const queue = [startUrl];
    let allowedHost: string | null = null;
    while (queue.length > 0 && pages.length < maxPages) {
      const current = queue.shift()!;
      const { response, finalUrl } = await safeFetch(
        current,
        {
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          },
        },
        { timeoutMs: REQUEST_TIMEOUT_MS, maxRedirects: 3 },
      );

      if (!response.ok) {
        warnings.push(`Skipped ${current} (HTTP ${response.status}).`);
        continue;
      }
      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
      if (contentType && !contentType.includes("html") && !contentType.includes("text/plain")) {
        warnings.push(`Skipped ${current} (not an HTML page).`);
        continue;
      }

      const normalizedFinal = normalizeCrawlUrl(finalUrl, finalUrl) ?? finalUrl;
      if (visited.has(normalizedFinal)) continue;
      visited.add(normalizedFinal);
      allowedHost ??= canonicalHost(new URL(normalizedFinal).hostname);

      const html = await readTextCapped(response, MAX_HTML_BYTES);
      pages.push(extractPageFields(normalizedFinal, html));

      for (const href of linksFromHtml(html)) {
        const next = normalizeCrawlUrl(href, normalizedFinal, true);
        if (!next || visited.has(next) || queue.includes(next)) continue;
        try {
          if (canonicalHost(new URL(next).hostname) !== allowedHost) continue;
        } catch {
          continue;
        }
        if (queue.length + visited.size < maxPages * 4) queue.push(next);
      }
    }

    if (pages.length === 0) {
      warnings.push("No crawlable pages were found for this URL.");
    }

    const candidates = discoverKeywords(pages, { maxPages, limit: 100 });
    return NextResponse.json({
      success: true,
      pagesCrawled: pages.length,
      candidates,
      pages: pages.map(({ url, title, headings }) => ({ url, title: title ?? null, headings: headings ?? [] })),
      warnings,
      // Make it explicit in the API response too: no volume or KD is measured.
      metricsUnavailable: true,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const blocked = error instanceof EgressBlockedError || error instanceof UrlValidationError;
    return NextResponse.json(
      {
        error: blocked ? (error as Error).message : "Keyword discovery failed.",
        details: blocked ? undefined : (error as Error).message,
      },
      { status: blocked ? 400 : 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
