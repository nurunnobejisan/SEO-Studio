import { NextResponse } from "next/server";
import { z } from "zod";
import { parseHtmlPage } from "@/core/crawler/parser";
import { normalizeCrawlUrl } from "@/core/crawler/url";
import { safeFetch, readTextCapped, EgressBlockedError } from "@/lib/security/egress";
import { UrlValidationError } from "@/core/crawler";
import {
  analyzeOnPage,
  languageFromHtml,
  scorePromptCoverage,
  withTopTerms,
} from "@/lib/native/onpage-analysis";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_HTML_BYTES = 1_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = "SeoStudioNativeAnalyze/1.0 (deterministic, self-hosted)";

const inputSchema = z.object({
  url: z.string().trim().min(1).max(2_000),
  prompt: z.string().trim().min(1).max(800).optional(),
  brandName: z.string().trim().max(200).optional(),
  domain: z.string().trim().max(300).optional(),
});

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function withScheme(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

/**
 * Zero-key native page analysis: fetch one page through the SSRF-safe egress
 * guard, parse it with the built-in crawler parser, and return deterministic
 * on-page signals. No provider API is contacted and no metric is simulated.
 */
export async function POST(req: Request) {
  const parsed = inputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid analysis request.", issues: parsed.error.issues },
      { status: 400, headers: NO_STORE },
    );
  }

  const startUrl = normalizeCrawlUrl(withScheme(parsed.data.url), withScheme(parsed.data.url));
  if (!startUrl) {
    return NextResponse.json({ error: "Enter a valid page URL or domain." }, { status: 400, headers: NO_STORE });
  }

  try {
    const { response, finalUrl } = await safeFetch(
      startUrl,
      {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      },
      { timeoutMs: REQUEST_TIMEOUT_MS, maxRedirects: 3 },
    );

    if (!response.ok) {
      return NextResponse.json(
        { error: `The page could not be analyzed (HTTP ${response.status}).` },
        { status: 502, headers: NO_STORE },
      );
    }
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (contentType && !contentType.includes("html") && !contentType.includes("text/plain")) {
      return NextResponse.json({ error: "The URL did not return an HTML page." }, { status: 415, headers: NO_STORE });
    }

    const html = await readTextCapped(response, MAX_HTML_BYTES);
    const parsedPage = parseHtmlPage(html, finalUrl ?? startUrl);
    const fields = {
      title: parsedPage.title,
      metaDescription: parsedPage.metaDescription,
      headings: parsedPage.h1H6.map((heading) => ({ level: heading.level, text: heading.text })),
      wordCount: parsedPage.wordCount,
      internalLinks: parsedPage.internalLinks,
      externalLinks: parsedPage.externalLinks,
      jsonLd: parsedPage.jsonLd,
      plainText: parsedPage.plainText,
      language: languageFromHtml(html),
    };
    const analysis = withTopTerms(analyzeOnPage(fields, html), fields.plainText);

    const promptCoverage = parsed.data.prompt
      ? scorePromptCoverage(parsed.data.prompt, { ...fields, schemaTypes: analysis.schemaTypes }, {
          brandName: parsed.data.brandName,
          domain: parsed.data.domain,
          pageUrl: finalUrl ?? startUrl,
        })
      : undefined;

    return NextResponse.json(
      {
        success: true,
        url: finalUrl ?? startUrl,
        page: analysis,
        ...(promptCoverage ? { promptCoverage } : {}),
        provenance: "measured-on-page",
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    const blocked = error instanceof EgressBlockedError || error instanceof UrlValidationError;
    return NextResponse.json(
      {
        error: blocked ? (error as Error).message : "Native page analysis failed.",
        details: blocked ? undefined : (error as Error).message,
      },
      { status: blocked ? 400 : 500, headers: NO_STORE },
    );
  }
}
