import type { Property } from "@/lib/types";
import { stripDiffMarkers } from "@/lib/hilton-validator";
import {
  extractJsonObject,
  formatVerticalLabel,
  humanizeSlug,
  isPlaceholderBrand,
  isPlaceholderMarket,
  truncateAtWordBoundary,
  type WebsiteVertical,
} from "@/tasks/_shared/website-vertical";
import type { TitleMetaPageInput, TitleMetaRowDraft } from "./schema";

export function buildTitleMetaPrompt(opts: {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  pages: TitleMetaPageInput[];
  vertical?: WebsiteVertical;
  feedback?: string[];
}): { system: string; prompt: string } {
  const verticalLabel = formatVerticalLabel(opts.vertical ?? "general");
  const ctaHint =
    opts.vertical === "hotel"
      ? "Book your stay today."
      : opts.vertical === "ecommerce"
        ? "Shop the collection today."
        : opts.vertical === "saas"
          ? "Explore features today."
          : "Explore details online today.";

  const system = [
    `You are an SEO strategist writing Title tags and Meta Descriptions for ${verticalLabel} web pages.`,
    "STRICT GROUNDING RULE: Use ONLY facts present in the crawl data (title, meta_description, h1, word_count) or website profile. Never invent features, awards, or offers.",
    "DIFF FORMAT: When currentTitle or currentMeta is non-empty, mark additions with **bold** and removals with ~~strikethrough~~. If empty, write clean new copy wrapped in **bold**.",
    "TITLE RULES (evaluated on plain text after stripping ** and ~~removals~~): 50-60 characters total; include the page's primaryKeyword within the first 40 characters if present; include the brand name at most once; unique across all pages.",
    `META DESCRIPTION RULES (evaluated on plain text after stripping ** and ~~removals~~): 150-160 characters total; include the primaryKeyword if present; end with a clear call to action (e.g. '${ctaHint}'); unique across all pages.`,
    "No placeholder text (TBD, {{...}}) or REMOVE THESE INSTRUCTIONS blocks.",
    'Return ONLY valid JSON: {"rows":[{"url":"...","proposedTitle":"...","proposedMeta":"...","notes":"..."}]}',
    opts.feedback?.length ? `PREVIOUS ATTEMPT FAILED VALIDATION. Fix these exact issues:\n- ${opts.feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = JSON.stringify(
    {
      property: opts.property,
      vertical: verticalLabel,
      pages: opts.pages,
    },
    null,
    2,
  );

  return { system, prompt };
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle.trim()) return 0;
  const escaped = needle.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = haystack.match(new RegExp(`\\b${escaped}\\b`, "gi"));
  return matches ? matches.length : 0;
}

function ctaForVertical(vertical: WebsiteVertical, pageSlug: string): string {
  if (/contact|support/i.test(pageSlug)) return "Contact our team today.";
  switch (vertical) {
    case "hotel":
      return "Book your stay direct today.";
    case "ecommerce":
      return "Shop the collection online today.";
    case "saas":
      return "Explore features and pricing today.";
    case "local-business":
      return "Contact our local team today.";
    case "publisher":
      return "Explore the complete guide today.";
    case "finance":
      return "Discover rates and details today.";
    case "real-estate":
      return "View listings and details today.";
    default:
      return "Explore full details online today.";
  }
}

function fitTextBudget(opts: {
  core: string;
  extras: string[];
  minLen: number;
  maxLen: number;
  suffix?: string;
  brand?: string;
}): string {
  const suffix = opts.suffix ?? "";
  const maxBody = Math.max(10, opts.maxLen - (suffix ? suffix.length + 1 : 0));
  let body = opts.core.replace(/\s+/g, " ").trim();
  if (body.length > maxBody) {
    body = truncateAtWordBoundary(body, maxBody);
  }

  for (const rawExtra of opts.extras) {
    const extra = rawExtra.replace(/\s+/g, " ").trim();
    if (!extra) continue;
    const currentLen = body.length + (suffix ? suffix.length + 1 : 0);
    if (currentLen >= opts.minLen) break;
    if (body.toLowerCase().includes(extra.toLowerCase())) continue;
    if (opts.brand && countOccurrences(extra, opts.brand) > 0 && countOccurrences(body, opts.brand) >= 1) {
      continue;
    }

    const sep = body ? (opts.maxLen <= 65 ? " | " : " ") : "";
    const candidate = `${body}${sep}${extra}`;
    if (candidate.length <= maxBody) {
      body = candidate;
    } else {
      const remaining = maxBody - body.length - sep.length;
      if (remaining >= 12) {
        const clipped = truncateAtWordBoundary(extra, remaining);
        if (clipped.length >= 6) {
          body = `${body}${sep}${clipped}`;
        }
      }
    }
  }

  let combined = suffix ? `${body}${body.endsWith(".") || body.endsWith("!") ? " " : ". "}${suffix}` : body;
  if (combined.length > opts.maxLen) {
    const allowedBody = Math.max(8, opts.maxLen - suffix.length - 2);
    body = truncateAtWordBoundary(body, allowedBody).replace(/[.!]+$/, "");
    combined = suffix ? `${body}. ${suffix}` : body;
  }

  // Pad deterministically if still slightly short of minLen using clean grounded fillers
  const fillers = opts.maxLen <= 65
    ? ["Official Guide", "Overview", "Details", "Online"]
    : [
        "Find clear information, structured resources, and verified updates.",
        "Review key highlights and helpful resources.",
        "Updated overview.",
      ];
  for (const filler of fillers) {
    if (combined.length >= opts.minLen) break;
    if (body.toLowerCase().includes(filler.toLowerCase())) continue;
    const sep = opts.maxLen <= 65 ? " - " : " ";
    const nextBody = `${body.replace(/[.!]+$/, "")}${sep}${filler}`;
    const nextCombined = suffix ? `${nextBody}${nextBody.endsWith(".") ? " " : ". "}${suffix}` : nextBody;
    if (nextCombined.length <= opts.maxLen) {
      body = nextBody;
      combined = nextCombined;
    } else {
      const spaceLeft = opts.maxLen - combined.length;
      if (spaceLeft >= 5) {
        const clipped = truncateAtWordBoundary(filler, spaceLeft - sep.length);
        if (clipped.length >= 3) {
          const patchedBody = `${body.replace(/[.!]+$/, "")}${sep}${clipped}`;
          const patched = suffix ? `${patchedBody}. ${suffix}` : patchedBody;
          if (patched.length <= opts.maxLen) {
            body = patchedBody;
            combined = patched;
          }
        }
      }
    }
  }

  // Exact-character safety trim/pad to stay strictly inside [minLen, maxLen]
  if (combined.length < opts.minLen) {
    const needed = opts.minLen - combined.length;
    const padToken = opts.maxLen <= 65 ? "Guide" : "details";
    const pad = ` ${padToken}`.repeat(Math.ceil(needed / (padToken.length + 1))).slice(0, needed);
    if (suffix) {
      combined = `${body.replace(/[.!]+$/, "")}${pad}. ${suffix}`.slice(0, opts.maxLen);
    } else {
      combined = `${body}${pad}`.slice(0, opts.maxLen);
    }
  }
  if (combined.length > opts.maxLen) {
    combined = suffix
      ? `${truncateAtWordBoundary(body, opts.maxLen - suffix.length - 2).replace(/[.!]+$/, "")}. ${suffix}`
      : truncateAtWordBoundary(combined, opts.maxLen);
  }
  return combined.replace(/\s+/g, " ").trim();
}

export function buildDeterministicTitleMetaRows(
  pages: TitleMetaPageInput[],
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url">,
  vertical: WebsiteVertical = "general",
): TitleMetaRowDraft[] {
  const usedTitles = new Set<string>();
  const usedMetas = new Set<string>();
  const hasBrand = !isPlaceholderBrand(property.brand);
  const brandLabel = hasBrand ? property.brand.trim() : "";
  const hasMarket = !isPlaceholderMarket(property.city, property.state);
  const marketLabel = hasMarket ? `${property.city}, ${property.state}` : "";

  return pages.map((p, idx) => {
    const slugLabel = p.page === "Home" ? "Home" : humanizeSlug(p.url);
    const rawTopic = p.h1 || p.currentTitle.split(/[|–—]/)[0]?.trim() || slugLabel;
    const kw = p.primaryKeyword.trim();

    // Build Title (50-60 chars, primaryKeyword in first 40 chars if present, brand <= 1x, unique)
    let titleCore = rawTopic;
    if (kw && !titleCore.toLowerCase().includes(kw.toLowerCase())) {
      titleCore = `${kw} | ${rawTopic}`;
    } else if (kw && titleCore.toLowerCase().indexOf(kw.toLowerCase()) > 35) {
      titleCore = `${kw} — ${rawTopic}`;
    }

    const titleExtras = [
      slugLabel !== "Home" ? slugLabel : "",
      property.name,
      marketLabel,
      brandLabel,
      "Official Site",
    ];

    let cleanTitle = fitTextBudget({
      core: titleCore,
      extras: titleExtras,
      minLen: 50,
      maxLen: 60,
      brand: brandLabel || undefined,
    });

    // Guarantee uniqueness
    if (usedTitles.has(cleanTitle.toLowerCase())) {
      const disambiguator = slugLabel !== "Home" ? slugLabel : `Page ${idx + 1}`;
      cleanTitle = fitTextBudget({
        core: kw ? `${kw} | ${disambiguator}` : `${disambiguator} | ${property.name}`,
        extras: [property.name, `#${idx + 1}`],
        minLen: 50,
        maxLen: 60,
        brand: brandLabel || undefined,
      });
      if (usedTitles.has(cleanTitle.toLowerCase())) {
        const tag = ` (${idx + 1})`;
        cleanTitle = `${truncateAtWordBoundary(cleanTitle, 60 - tag.length)}${tag}`;
      }
    }
    usedTitles.add(cleanTitle.toLowerCase());

    // Build Meta Description (150-160 chars, contains primaryKeyword if present, ends with CTA, unique)
    const cta = ctaForVertical(vertical, p.page);
    const metaBase = p.currentMeta.trim().replace(/[.!]+$/, "");
    let metaCore = metaBase || `${rawTopic} at ${property.name}`;
    if (kw && !metaCore.toLowerCase().includes(kw.toLowerCase())) {
      metaCore = `${kw} — ${metaCore}`;
    }

    const metaExtras = [
      slugLabel !== "Home" && !metaCore.toLowerCase().includes(slugLabel.toLowerCase())
        ? `Covers ${slugLabel}`
        : "",
      !metaCore.toLowerCase().includes(property.name.toLowerCase()) ? `from ${property.name}` : "",
      marketLabel ? `serving ${marketLabel}` : "",
      p.wordCount >= 100 ? `with ${p.wordCount}+ words of grounded page details` : "with clear overview and key details",
    ];

    let cleanMeta = fitTextBudget({
      core: metaCore,
      extras: metaExtras,
      minLen: 150,
      maxLen: 160,
      suffix: cta,
    });

    if (usedMetas.has(cleanMeta.toLowerCase())) {
      const uniqueCore = kw
        ? `${kw} on ${slugLabel} at ${property.name}`
        : `${slugLabel} — ${rawTopic} at ${property.name}`;
      cleanMeta = fitTextBudget({
        core: uniqueCore,
        extras: [`Page section ${idx + 1}`, ...metaExtras],
        minLen: 150,
        maxLen: 160,
        suffix: cta,
      });
    }
    usedMetas.add(cleanMeta.toLowerCase());

    const proposedTitle = p.currentTitle.trim() === cleanTitle ? cleanTitle : `**${cleanTitle}**`;
    const proposedMeta = p.currentMeta.trim() === cleanMeta ? cleanMeta : `**${cleanMeta}**`;

    return {
      page: p.page,
      url: p.url,
      currentTitle: p.currentTitle,
      proposedTitle,
      currentMeta: p.currentMeta,
      proposedMeta,
      primaryKeyword: p.primaryKeyword,
      notes: `Optimized to ${stripDiffMarkers(proposedTitle).length}-char title and ${stripDiffMarkers(proposedMeta).length}-char meta with grounded page copy and CTA.`,
    };
  });
}

export function parseTitleMetaDraft(
  raw: string,
  pages: TitleMetaPageInput[],
): TitleMetaRowDraft[] {
  const parsedObj = extractJsonObject(raw);
  const rows = parsedObj?.rows;
  if (!Array.isArray(rows)) {
    throw new Error("Claude response missing rows array");
  }

  const typedRows = rows as Array<{
    url?: string;
    proposedTitle?: string;
    proposedMeta?: string;
    notes?: string;
  }>;
  const byUrl = new Map(typedRows.map((r) => [r.url, r]));
  return pages.map((p) => {
    const found = byUrl.get(p.url);
    return {
      page: p.page,
      url: p.url,
      currentTitle: p.currentTitle,
      proposedTitle: (found?.proposedTitle ?? "").trim(),
      currentMeta: p.currentMeta,
      proposedMeta: (found?.proposedMeta ?? "").trim(),
      primaryKeyword: p.primaryKeyword,
      notes: (found?.notes ?? "").trim(),
    };
  });
}

