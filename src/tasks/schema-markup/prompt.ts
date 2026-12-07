import type { CrawlPageRecord } from "@/core/crawler";
import type { Property } from "@/lib/types";
import {
  extractJsonArray,
  formatVerticalLabel,
  humanizeSlug,
  isPlaceholderMarket,
  truncateAtWordBoundary,
  type WebsiteVertical,
} from "@/tasks/_shared/website-vertical";
import { lintJsonLdNode } from "../../../healing/jsonld-linter";
import type { JsonLdNode } from "../../../rules/types";
import { schemaMarkupItemSchema, type SchemaMarkupItemDraft, type SchemaPageCandidate } from "./schema";

function extractExistingSchemaTypes(jsonLdBlocks: string[]): string[] {
  const types: string[] = [];
  for (const block of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(block) as Record<string, unknown> | Array<Record<string, unknown>>;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (typeof item?.["@type"] === "string") {
          types.push(item["@type"]);
        } else if (Array.isArray(item?.["@type"])) {
          for (const t of item["@type"]) {
            if (typeof t === "string") types.push(t);
          }
        }
      }
    } catch {
      // Ignore malformed existing JSON-LD; validator/Claude will report it as incomplete
    }
  }
  return [...new Set(types)];
}

export function extractSchemaCandidates(pages: CrawlPageRecord[]): SchemaPageCandidate[] {
  return pages.map((p) => {
    const h1 = p.h1H6.find((h) => h.level === 1)?.text ?? "";
    return {
      pageUrl: p.url,
      title: p.title ?? "",
      metaDescription: p.metaDescription ?? "",
      h1,
      existingTypes: extractExistingSchemaTypes(p.jsonLd),
      existingJsonLdRaw: p.jsonLd.slice(0, 3),
      openGraph: p.openGraph,
    };
  });
}

export function buildSchemaMarkupPrompt(opts: {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  candidates: SchemaPageCandidate[];
  vertical?: WebsiteVertical;
  feedback?: string[];
}): { system: string; prompt: string } {
  const verticalLabel = formatVerticalLabel(opts.vertical ?? "general");
  const system = `You are a Principal Structured Data (Schema.org JSON-LD) Architect specializing in ${verticalLabel} websites.
Audit existing JSON-LD on each crawled page and generate valid, Google-compliant Schema.org JSON-LD (e.g., WebSite, Organization, LocalBusiness, Hotel, Product, Article, AboutPage, ContactPage, FAQPage, BreadcrumbList).

STRICT GROUNDING RULES:
- ONLY use facts explicitly present in the WEBSITE/PROPERTY profile, crawled page title/meta/H1, OpenGraph, or existing JSON-LD.
- NEVER fabricate street addresses, postal codes, telephone numbers, star ratings, aggregateRating scores/reviewCounts, priceRange, or geo coordinates if they are not in the input. Omit unknown optional fields rather than guessing.
- Every jsonLd object MUST have "@context": "https://schema.org" and a valid "@type".
- Output ONLY a valid JSON array.`;

  const feedbackBlock =
    opts.feedback && opts.feedback.length > 0
      ? `\n\nPREVIOUS VALIDATION FEEDBACK (FIX ALL):\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
      : "";

  const prompt = `WEBSITE / PROPERTY:
- Name: ${opts.property.name} (${opts.property.brand})
- Industry Vertical: ${verticalLabel}
- City/State: ${opts.property.city}, ${opts.property.state}
- URL: ${opts.property.url ?? "N/A"}
- Notes: ${opts.property.notes ?? "None"}

CRAWLED PAGES (${opts.candidates.length}):
${JSON.stringify(opts.candidates.slice(0, 25), null, 2)}
${feedbackBlock}

Return ONLY a JSON array of objects with keys:
- "pageUrl": string (exact pageUrl from input)
- "schemaType": string (e.g. "WebSite", "Organization", "Hotel", "Article", "BreadcrumbList")
- "existingTypes": string[] (from input)
- "status": "missing" | "incomplete" | "valid"
- "jsonLd": object (complete valid Schema.org JSON-LD object with "@context": "https://schema.org" and "@type")
- "notes": string (short implementation note)`;

  return { system, prompt };
}

function buildBreadcrumbItems(pageUrl: string, siteName: string): Array<Record<string, unknown>> {
  try {
    const parsed = new URL(pageUrl);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const items: Array<Record<string, unknown>> = [
      {
        "@type": "ListItem",
        position: 1,
        name: siteName || "Home",
        item: `${parsed.origin}/`,
      },
    ];
    let acc = "";
    for (let i = 0; i < segments.length; i++) {
      acc += `/${segments[i]}`;
      items.push({
        "@type": "ListItem",
        position: i + 2,
        name: humanizeSlug(`${parsed.origin}${acc}`),
        item: `${parsed.origin}${acc}`,
      });
    }
    return items;
  } catch {
    return [
      {
        "@type": "ListItem",
        position: 1,
        name: siteName || "Home",
        item: pageUrl,
      },
    ];
  }
}

export function buildDeterministicSchemaMarkupItems(
  candidates: SchemaPageCandidate[],
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">,
  vertical: WebsiteVertical = "general",
): SchemaMarkupItemDraft[] {
  const hasMarket = !isPlaceholderMarket(property.city, property.state);

  return candidates.slice(0, 25).map((candidate) => {
    let pathname = "/";
    try {
      pathname = new URL(candidate.pageUrl).pathname.toLowerCase();
    } catch {
      pathname = "/";
    }
    const isHome = pathname === "" || pathname === "/";
    const combinedText = `${pathname} ${candidate.title} ${candidate.h1}`.toLowerCase();

    let schemaType = "WebPage";
    const jsonLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: truncateAtWordBoundary(candidate.title || candidate.h1 || property.name, 110),
      url: candidate.pageUrl,
    };

    if (candidate.metaDescription.trim()) {
      jsonLd.description = truncateAtWordBoundary(candidate.metaDescription, 220);
    }

    if (isHome) {
      if (vertical === "hotel") {
        schemaType = "Hotel";
        jsonLd["@type"] = "Hotel";
        jsonLd.name = property.name;
        if (hasMarket) {
          jsonLd.address = {
            "@type": "PostalAddress",
            addressLocality: property.city,
            ...(property.state ? { addressRegion: property.state } : {}),
          };
        }
      } else if (vertical === "local-business") {
        schemaType = "LocalBusiness";
        jsonLd["@type"] = "LocalBusiness";
        jsonLd.name = property.name;
        if (hasMarket) {
          jsonLd.address = {
            "@type": "PostalAddress",
            addressLocality: property.city,
            ...(property.state ? { addressRegion: property.state } : {}),
          };
        }
      } else {
        schemaType = "WebSite";
        jsonLd["@type"] = "WebSite";
        jsonLd.name = property.name;
        jsonLd.url = candidate.pageUrl;
      }
    } else if (/\/(?:about|team|company|story)\b/i.test(pathname)) {
      schemaType = "AboutPage";
      jsonLd["@type"] = "AboutPage";
    } else if (/\/(?:contact|support|reach-us|get-in-touch)\b/i.test(pathname)) {
      schemaType = "ContactPage";
      jsonLd["@type"] = "ContactPage";
    } else if (/\/(?:blog|news|article|guide|insights|post)\b/i.test(pathname)) {
      schemaType = "Article";
      jsonLd["@type"] = "Article";
      jsonLd.headline = truncateAtWordBoundary(candidate.h1 || candidate.title || humanizeSlug(candidate.pageUrl), 110);
    } else if (vertical === "hotel" && /\b(?:dining|restaurant|menu|bistro|bar|cafe)\b/i.test(combinedText)) {
      schemaType = "Restaurant";
      jsonLd["@type"] = "Restaurant";
      jsonLd.name = truncateAtWordBoundary(candidate.h1 || candidate.title || property.name, 100);
    } else if (vertical === "hotel" && /\b(?:room|suite|accommodation)\b/i.test(combinedText)) {
      schemaType = "Room";
      jsonLd["@type"] = "Room";
      jsonLd.name = truncateAtWordBoundary(candidate.h1 || candidate.title || humanizeSlug(candidate.pageUrl), 100);
    } else {
      schemaType = "BreadcrumbList";
      jsonLd["@type"] = "BreadcrumbList";
      jsonLd.itemListElement = buildBreadcrumbItems(candidate.pageUrl, property.name);
      delete jsonLd.description;
      delete jsonLd.name;
      delete jsonLd.url;
    }

    let status: SchemaMarkupItemDraft["status"] = "missing";
    let notes = `Generated grounded ${schemaType} JSON-LD from crawled page metadata.`;
    if (candidate.existingTypes.length > 0) {
      let existingValid = false;
      for (const rawBlock of candidate.existingJsonLdRaw) {
        try {
          const parsed = JSON.parse(rawBlock) as JsonLdNode;
          const lint = lintJsonLdNode(parsed, "$");
          if (lint.valid) {
            existingValid = true;
            break;
          }
        } catch {
          // malformed block
        }
      }
      status = existingValid ? "valid" : "incomplete";
      notes = existingValid
        ? `Verified existing ${candidate.existingTypes.join(", ")} JSON-LD; provided complementary ${schemaType} block.`
        : `Existing JSON-LD (${candidate.existingTypes.join(", ")}) is missing recommended properties; provided clean ${schemaType} markup.`;
    }

    return schemaMarkupItemSchema.parse({
      pageUrl: candidate.pageUrl,
      schemaType,
      existingTypes: candidate.existingTypes,
      status,
      jsonLd,
      notes,
    });
  });
}

export function parseSchemaMarkupDraft(rawText: string): SchemaMarkupItemDraft[] {
  const parsed = extractJsonArray(rawText);
  if (!parsed) {
    throw new Error("Claude response did not contain a JSON array.");
  }

  return parsed.map((row) => schemaMarkupItemSchema.parse(row));
}

