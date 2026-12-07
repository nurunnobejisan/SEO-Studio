import { NextResponse } from "next/server";
import { z } from "zod";
import { generateClaudeText, isClaudeConfigured } from "@/core/claude";
import { clientKey, consume, RATE_LIMITS } from "@/lib/security/rate-limit";
import { buildSchemaOptimizationPrompt, parseSchemaOptimizationDraft } from "@/tasks/schema-optimization-deliverable/prompt";
import { renderSchemaOptimizationDeliverable } from "@/tasks/schema-optimization-deliverable/render";
import { validateSchemaOptimizationDeliverable } from "@/tasks/schema-optimization-deliverable/validator";
import type { SchemaOptimizationInput } from "@/tasks/schema-optimization-deliverable/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQ_TIMEOUT_MS = 90_000;
const PAGE_TIMEOUT_MS = 10_000;
const MAX_PAGES = 8;

const requestSchema = z.object({
  url: z.string().trim().url("Valid URL required"),
  businessCategory: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
});

type CrawledPage = {
  url: string;
  title?: string | null;
  metaDescription?: string | null;
  h1?: string;
  jsonLd?: string[];
  textSnippet?: string;
};

function withTimeout<T>(promise: Promise<T>, ms: number, label = "Request timed out"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

function stripTags(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(html: string, re: RegExp): string | undefined {
  const m = html.match(re);
  return m?.[1]?.trim() || undefined;
}

function extractJsonLd(html: string): string[] {
  const out: string[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 3) {
    const txt = m[1].trim();
    if (txt) out.push(txt.slice(0, 4000));
  }
  return out;
}

function extractLinks(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  const base = new URL(baseUrl);
  while ((m = re.exec(html)) && out.length < 200) {
    try {
      const u = new URL(m[1], baseUrl);
      if (u.hostname !== base.hostname) continue;
      u.hash = "";
      if (/\.(pdf|jpg|jpeg|png|gif|webp|svg|zip|css|js|ico|xml)$/i.test(u.pathname)) continue;
      const s = u.toString();
      if (!out.includes(s)) out.push(s);
    } catch { /* ignore */ }
  }
  return out;
}

function scoreLink(url: string): number {
  const p = url.toLowerCase();
  let score = 0;
  const good = ["about", "hotel", "overview", "room", "suite", "dining", "restaurant", "menu", "offer", "package", "event", "meeting", "wedding", "location", "attraction", "thing", "contact", "faq", "service", "product"];
  for (const k of good) if (p.includes(k)) score += 10;
  if (p === "/" || p.endsWith(".com/") || p.endsWith(".org/") || p.endsWith(".net/")) score += 5;
  const depth = new URL(url).pathname.split("/").filter(Boolean).length;
  score -= depth;
  return score;
}

async function fetchPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const res = await withTimeout(fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; SEO-StudioBot/1.0; +https://seo-studio-one.vercel.app)" },
      redirect: "follow",
    }), PAGE_TIMEOUT_MS, `Fetch timed out: ${url}`);
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("text/html")) return null;
    const html = await res.text();
    return { html: html.slice(0, 300_000), finalUrl: res.url || url };
  } catch {
    return null;
  }
}

function parsePage(url: string, html: string): CrawledPage {
  const title = firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i)?.replace(/\s+/g, " ");
  const metaDescription =
    firstMatch(html, /<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
    firstMatch(html, /<meta[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
  const h1 = firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i)?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const jsonLd = extractJsonLd(html);
  const bodyText = stripTags(firstMatch(html, /<body[^>]*>([\s\S]*?)<\/body>/i) || html).slice(0, 1200);
  return { url, title: title || null, metaDescription: metaDescription || null, h1, jsonLd, textSnippet: bodyText };
}

async function crawlSite(targetUrl: string): Promise<CrawledPage[]> {
  const base = new URL(targetUrl);
  const home = await fetchPage(base.toString());
  const pages: CrawledPage[] = [];
  const seen = new Set<string>();

  if (home) {
    seen.add(home.finalUrl);
    pages.push(parsePage(home.finalUrl, home.html));
    const links = extractLinks(home.html, home.finalUrl)
      .filter((l) => !seen.has(l))
      .sort((a, b) => scoreLink(b) - scoreLink(a));
    const selected = links.slice(0, MAX_PAGES - 1);
    for (const link of selected) {
      if (pages.length >= MAX_PAGES) break;
      if (seen.has(link)) continue;
      seen.add(link);
      const p = await fetchPage(link);
      if (p) pages.push(parsePage(p.finalUrl, p.html));
    }
  } else {
    pages.push({ url: targetUrl, title: null, metaDescription: null, h1: "", jsonLd: [], textSnippet: "" });
  }

  return pages;
}

export async function POST(req: Request) {
  const rateResult = consume(`route:schema-deliverable:${clientKey(req.headers)}`, RATE_LIMITS.aiGeneration);
  if (!rateResult.allowed) {
    return NextResponse.json({ error: "Too many requests. Please retry later.", code: "rate_limited" }, {
      status: 429,
      headers: { "Retry-After": String(rateResult.retryAfter) },
    });
  }

  if (!isClaudeConfigured()) {
    return NextResponse.json({ error: "AI unavailable: no model/provider configured" }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  }

  const { url, businessCategory, notes } = parsed.data;

  try {
    const crawledPages = await withTimeout(crawlSite(url), 45_000, "Crawl timed out");
    if (crawledPages.length === 0) {
      return NextResponse.json({ error: "Could not fetch the target URL." }, { status: 502 });
    }

    const hostname = new URL(url).hostname;
    const brandName = crawledPages[0]?.title?.split(/[|\-–—]/)[0]?.trim() || hostname;

    const input: SchemaOptimizationInput = {
      property: {
        name: brandName,
        brand: brandName,
        url,
        city: "",
        state: "",
        notes: notes || "",
      },
      targetUrl: url,
      supplementary: {
        businessCategory: businessCategory || undefined,
        subpageUrls: crawledPages.map((p) => p.url),
        existingJsonLdOrNotes: crawledPages.some((p) => (p.jsonLd?.length ?? 0) > 0)
          ? "Existing JSON-LD detected on crawled pages; see crawled page data."
          : undefined,
      },
      crawledPages: crawledPages.map((p) => ({
        url: p.url,
        title: p.title ?? null,
        metaDescription: p.metaDescription ?? null,
        h1: p.h1,
        jsonLd: p.jsonLd,
      })),
    };

    const { system, prompt } = buildSchemaOptimizationPrompt({ input });

    const raw = await withTimeout(
      generateClaudeText({
        system,
        prompt,
        maxTokens: 8192,
        taskId: "schema-optimization-deliverable",
        task: "schema_generation",
        brand: brandName,
      }),
      REQ_TIMEOUT_MS,
      "AI generation timed out"
    );

    let draft: unknown;
    try {
      draft = parseSchemaOptimizationDraft(raw);
    } catch (e) {
      return NextResponse.json({
        error: "Model returned unparseable output.",
        detail: e instanceof Error ? e.message : String(e),
      }, { status: 502 });
    }

    const validated = validateSchemaOptimizationDeliverable(draft);
    if (!validated.success || !validated.data) {
      return NextResponse.json({
        error: "Generated deliverable failed validation.",
        issues: validated.errors.slice(0, 20),
      }, { status: 502 });
    }

    const markdown = renderSchemaOptimizationDeliverable(validated.data);
    return NextResponse.json({
      ok: true,
      markdown,
      deliverable: validated.data,
      crawledUrls: crawledPages.map((p) => p.url),
      crawledCount: crawledPages.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Schema deliverable generation failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
