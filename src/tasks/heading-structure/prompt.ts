import type { HeadingEntry } from "@/core/crawler";
import type { Property } from "@/lib/types";
import {
  extractJsonObject,
  formatVerticalLabel,
  humanizeSlug,
  truncateAtWordBoundary,
  type WebsiteVertical,
} from "@/tasks/_shared/website-vertical";
import type { HeadingStructurePageInput, HeadingStructureRowDraft } from "./schema";

const STYLING_ONLY_HEADING_RE = /^(?:click here|read more|learn more|book now|menu|close|submit|search|\W+)$/i;

/**
 * Deterministic heading checks (no Claude).
 * Detects: missing H1, multiple H1s, skipped levels (e.g. H2 -> H4), empty headings,
 * duplicate H1 across pages, and headings used only for styling.
 */
export function detectDeterministicHeadingIssues(
  pages: Array<{ url: string; headings: HeadingEntry[] }>,
): Map<string, string[]> {
  const issuesByUrl = new Map<string, string[]>();
  const h1Owners = new Map<string, string[]>();

  for (const p of pages) {
    const issues: string[] = [];
    const h1s = p.headings.filter((h) => h.level === 1);

    if (h1s.length === 0) {
      issues.push("Missing H1");
    } else if (h1s.length > 1) {
      issues.push(`Multiple H1s (${h1s.length})`);
    }

    for (const h1 of h1s) {
      const key = h1.text.trim().toLowerCase();
      if (!key) continue;
      const list = h1Owners.get(key) ?? [];
      list.push(p.url);
      h1Owners.set(key, list);
    }

    let prevLevel = 0;
    let hasEmpty = false;
    let hasStylingOnly = false;
    const skipped: string[] = [];

    for (const h of p.headings) {
      const text = h.text.trim();
      if (!text) {
        hasEmpty = true;
      } else if (STYLING_ONLY_HEADING_RE.test(text) || text.length > 140) {
        hasStylingOnly = true;
      }
      if (prevLevel > 0 && h.level - prevLevel > 1) {
        skipped.push(`H${prevLevel} to H${h.level}`);
      }
      prevLevel = h.level;
    }

    if (hasEmpty) issues.push("Empty heading");
    if (skipped.length > 0) issues.push(`Skipped heading level (${skipped.join(", ")})`);
    if (hasStylingOnly) issues.push("Heading used only for styling");

    issuesByUrl.set(p.url, issues);
  }

  for (const [, urls] of h1Owners.entries()) {
    if (urls.length > 1) {
      for (const u of urls) {
        const list = issuesByUrl.get(u) ?? [];
        list.push("Duplicate H1 across pages");
        issuesByUrl.set(u, list);
      }
    }
  }

  return issuesByUrl;
}

export function buildHeadingStructurePrompt(opts: {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  pages: HeadingStructurePageInput[];
  vertical?: WebsiteVertical;
  feedback?: string[];
}): { system: string; prompt: string } {
  const verticalLabel = formatVerticalLabel(opts.vertical ?? "general");
  const system = [
    `You are an SEO strategist optimizing page heading hierarchies (H1 and H2) for ${verticalLabel} websites.`,
    "STRICT GROUNDING RULE: Use ONLY facts present in the crawl data (title, headings, wordCount) or website profile. Never invent features, awards, or offers.",
    "DIFF FORMAT: When current H1 or H2 text exists, mark additions with **bold** and removals with ~~strikethrough~~. If missing, write clean new copy wrapped in **bold**.",
    "RULES (evaluated on plain text after stripping ** and ~~removals~~):",
    "- Exactly ONE H1 per page, under 70 characters.",
    "- Include the page's primaryKeyword in the H1 and naturally in at least one H2 (when primaryKeyword is present).",
    "- No skipped heading levels (H1 followed by H2s only).",
    "- No duplicate H1 across pages.",
    "- No placeholder text (TBD, {{...}}) or REMOVE THESE INSTRUCTIONS.",
    'Return ONLY valid JSON: {"rows":[{"url":"...","proposedH1":"...","proposedH2List":["..."],"notes":"..."}]}',
    opts.feedback?.length ? `PREVIOUS ATTEMPT FAILED VALIDATION. Fix these exact issues:\n- ${opts.feedback.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = JSON.stringify({ property: opts.property, vertical: verticalLabel, pages: opts.pages }, null, 2);
  return { system, prompt };
}

function defaultH2sForVertical(
  vertical: WebsiteVertical,
  pageLabel: string,
): string[] {
  switch (vertical) {
    case "hotel":
      return [`${pageLabel} Overview & Guest Experience`, "Amenities, Location & Booking Details"];
    case "ecommerce":
      return [`${pageLabel} Key Features & Specifications`, "Customer Guide & Ordering Information"];
    case "saas":
      return [`${pageLabel} Core Capabilities`, "Workflow Benefits & Frequently Asked Questions"];
    case "local-business":
      return [`${pageLabel} Services & Coverage`, "Why Clients Choose Us & Contact Information"];
    case "publisher":
      return [`${pageLabel} Key Takeaways`, "In-Depth Guide & Frequently Asked Questions"];
    default:
      return [`${pageLabel} Overview & Highlights`, "Key Details & Frequently Asked Questions"];
  }
}

export function buildDeterministicHeadingStructureRows(
  pages: HeadingStructurePageInput[],
  property: Pick<Property, "name" | "brand" | "city" | "state">,
  vertical: WebsiteVertical = "general",
): HeadingStructureRowDraft[] {
  const usedH1s = new Set<string>();

  return pages.map((p, idx) => {
    const currentH1 = p.headings.find((h) => h.level === 1)?.text.trim() ?? "";
    const currentH2List = p.headings
      .filter((h) => h.level === 2)
      .map((h) => h.text.trim())
      .filter((t) => Boolean(t) && !STYLING_ONLY_HEADING_RE.test(t));

    const slugLabel = p.page === "Home" ? property.name : humanizeSlug(p.url);
    const titleTopic = p.title.split(/[|–—]/)[0]?.trim() || "";
    const kw = p.primaryKeyword.trim();

    let cleanH1 = currentH1 && !STYLING_ONLY_HEADING_RE.test(currentH1)
      ? currentH1
      : titleTopic || slugLabel || property.name;

    if (kw && !cleanH1.toLowerCase().includes(kw.toLowerCase())) {
      cleanH1 = slugLabel && slugLabel.toLowerCase() !== kw.toLowerCase()
        ? `${kw} — ${slugLabel}`
        : kw;
    }

    cleanH1 = truncateAtWordBoundary(cleanH1, 68);
    if (!cleanH1) cleanH1 = truncateAtWordBoundary(property.name || `Page ${idx + 1}`, 68);

    if (usedH1s.has(cleanH1.toLowerCase())) {
      const suffix = p.page === "Home" ? `(${idx + 1})` : `— ${slugLabel}`;
      const candidate = kw
        ? `${kw} ${suffix}`
        : `${truncateAtWordBoundary(cleanH1, Math.max(20, 68 - suffix.length - 1))} ${suffix}`;
      cleanH1 = truncateAtWordBoundary(candidate, 68);
      if (usedH1s.has(cleanH1.toLowerCase())) {
        const tag = ` (${idx + 1})`;
        cleanH1 = `${truncateAtWordBoundary(cleanH1, 68 - tag.length)}${tag}`;
      }
    }
    usedH1s.add(cleanH1.toLowerCase());

    let h2s = currentH2List.slice(0, 6);
    if (h2s.length === 0) {
      h2s = defaultH2sForVertical(vertical, slugLabel || property.name);
    }
    if (kw && !h2s.some((h) => h.toLowerCase().includes(kw.toLowerCase()))) {
      h2s = [`${kw} Overview`, ...h2s.slice(0, 4)];
    }

    const proposedH1 = currentH1 === cleanH1 ? cleanH1 : `**${cleanH1}**`;
    const proposedH2List = h2s.map((h) => (currentH2List.includes(h) ? h : `**${h}**`));
    const issue = p.deterministicIssues.length > 0 ? p.deterministicIssues.join("; ") : "None";

    return {
      page: p.page,
      url: p.url,
      currentH1,
      proposedH1,
      currentH2List,
      proposedH2List,
      proposedOutlineLevels: [1, ...proposedH2List.map(() => 2)],
      issue,
      primaryKeyword: p.primaryKeyword,
      notes:
        issue === "None"
          ? "Verified single H1 (<70 chars) and sequential H2 hierarchy."
          : `Resolved heading issues (${issue}) with a unique <70-char H1 and sequential H2 outline.`,
    };
  });
}

export function parseHeadingStructureDraft(
  raw: string,
  pages: HeadingStructurePageInput[],
): HeadingStructureRowDraft[] {
  const parsedObj = extractJsonObject(raw);
  const rows = parsedObj?.rows;
  if (!Array.isArray(rows)) {
    throw new Error("Claude response missing rows array");
  }

  const typedRows = rows as Array<{
    url?: string;
    proposedH1?: string;
    proposedH2List?: string[];
    proposedOutlineLevels?: number[];
    notes?: string;
  }>;
  const byUrl = new Map(typedRows.map((r) => [r.url, r]));
  return pages.map((p) => {
    const found = byUrl.get(p.url);
    const currentH1 = p.headings.find((h) => h.level === 1)?.text ?? "";
    const currentH2List = p.headings.filter((h) => h.level === 2).map((h) => h.text);

    return {
      page: p.page,
      url: p.url,
      currentH1,
      proposedH1: (found?.proposedH1 ?? "").trim(),
      currentH2List,
      proposedH2List: Array.isArray(found?.proposedH2List) ? found!.proposedH2List.map((s) => s.trim()).filter(Boolean) : [],
      proposedOutlineLevels: found?.proposedOutlineLevels,
      issue: p.deterministicIssues.length > 0 ? p.deterministicIssues.join("; ") : "None",
      primaryKeyword: p.primaryKeyword,
      notes: (found?.notes ?? "").trim(),
    };
  });
}

