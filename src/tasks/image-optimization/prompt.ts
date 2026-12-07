import type { CrawlPageRecord } from "@/core/crawler";
import type { Property } from "@/lib/types";
import {
  extractJsonArray,
  formatVerticalLabel,
  humanizeSlug,
  truncateAtWordBoundary,
  type WebsiteVertical,
} from "@/tasks/_shared/website-vertical";
import {
  imageOptimizationRowSchema,
  type ImageAuditCandidate,
  type ImageOptimizationRowDraft,
  type ImageOptimizationSummary,
} from "./schema";

const GENERIC_ALT_RE = /^(?:img[-_]?\d*|dsc\d*|image\d*|photo\d*|picture\d*|banner|\S+\.(?:jpe?g|png|webp|gif|svg))$/i;

export function detectDeterministicImageIssues(
  pages: CrawlPageRecord[],
  kwMap: Map<string, string>,
): { candidates: ImageAuditCandidate[]; summary: ImageOptimizationSummary } {
  const candidates: ImageAuditCandidate[] = [];
  let totalImages = 0;
  let missingAltCount = 0;
  let genericAltCount = 0;
  let oversizedCount = 0;
  let missingDimensionsCount = 0;
  let nonNextGenCount = 0;

  for (const page of pages) {
    let pathname = "/";
    try {
      pathname = new URL(page.url).pathname.replace(/\/$/, "") || "/";
    } catch {
      pathname = "/";
    }
    const primaryKeyword = kwMap.get(page.url) ?? kwMap.get(pathname) ?? "";

    for (const img of page.images) {
      totalImages++;
      const issues: string[] = [];
      const currentAlt = (img.alt ?? "").trim();

      if (!currentAlt) {
        missingAltCount++;
        issues.push("Missing alt attribute");
      } else if (GENERIC_ALT_RE.test(currentAlt)) {
        genericAltCount++;
        issues.push("Generic/filename alt text");
      }

      if (img.fileSize !== null && img.fileSize > 200_000) {
        oversizedCount++;
        issues.push(`Large file size (${Math.round(img.fileSize / 1024)} KB > 200 KB)`);
      }

      if (img.width === null || img.height === null) {
        missingDimensionsCount++;
        issues.push("Missing width/height attributes (CLS risk)");
      }

      if (/\.(?:jpe?g|png)(?:\?|$)/i.test(img.src)) {
        nonNextGenCount++;
        issues.push("Legacy JPEG/PNG format (consider WebP/AVIF)");
      }

      if (issues.length > 0) {
        candidates.push({
          pageUrl: page.url,
          pageTitle: page.title ?? "",
          primaryKeyword,
          imageSrc: img.src,
          currentAlt,
          width: img.width,
          height: img.height,
          fileSize: img.fileSize,
          issues,
        });
      }
    }
  }

  return {
    candidates,
    summary: {
      totalImages,
      missingAltCount,
      genericAltCount,
      oversizedCount,
      missingDimensionsCount,
      nonNextGenCount,
    },
  };
}

export function buildImageOptimizationPrompt(opts: {
  property: Pick<Property, "name" | "brand" | "city" | "state" | "url" | "notes">;
  candidates: ImageAuditCandidate[];
  vertical?: WebsiteVertical;
  feedback?: string[];
}): { system: string; prompt: string } {
  const verticalLabel = formatVerticalLabel(opts.vertical ?? "general");
  const system = `You are an Expert SEO & Web Performance Specialist for ${verticalLabel} websites.
Write descriptive, accessible, concise alt text and image optimization recommendations.

STRICT GROUNDING RULES:
- ONLY output rows for pageUrl + imageSrc pairs provided in the input list.
- Proposed alt text MUST be <= 125 characters, descriptive, natural, and grounded in the page title, image filename/path, and website name/context.
- Do NOT invent visual details not supported by the page title, URL, filename, or property notes.
- Do NOT stuff keywords or start alt text with "image of" or "photo of".
- Output ONLY a valid JSON array.`;

  const feedbackBlock =
    opts.feedback && opts.feedback.length > 0
      ? `\n\nPREVIOUS VALIDATION FEEDBACK (FIX ALL):\n${opts.feedback.map((f) => `- ${f}`).join("\n")}`
      : "";

  const prompt = `WEBSITE / PROPERTY:
- Name: ${opts.property.name} (${opts.property.brand})
- Industry Vertical: ${verticalLabel}
- Location: ${opts.property.city}, ${opts.property.state}

IMAGE CANDIDATES (${opts.candidates.length}):
${JSON.stringify(opts.candidates.slice(0, 60), null, 2)}
${feedbackBlock}

Return ONLY a JSON array of objects with keys:
- "pageUrl": string (exact pageUrl from input)
- "imageSrc": string (exact imageSrc from input)
- "currentAlt": string (exact currentAlt from input, or "")
- "proposedAlt": string (descriptive alt text <= 125 chars)
- "issue": string (summary of detected issues)
- "recommendation": string (actionable compression/format/dimension/alt fix)`;

  return { system, prompt };
}

function readableImageStem(imageSrc: string): string {
  try {
    const pathname = new URL(imageSrc, "https://example.com").pathname;
    const filename = pathname.split("/").pop() || "";
    const stem = filename
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\d{3,}\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (
      !stem ||
      stem.length < 3 ||
      /^(?:img|dsc|image|photo|picture|banner|pic|asset|file|[a-f0-9]{8,})$/i.test(stem)
    ) {
      return "";
    }
    return stem.replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return "";
  }
}

export function buildDeterministicImageOptimizationRows(
  candidates: ImageAuditCandidate[],
  property: Pick<Property, "name" | "brand" | "city" | "state">,
): ImageOptimizationRowDraft[] {
  return candidates.slice(0, 60).map((c) => {
    const current = c.currentAlt.trim();
    const needsAlt = !current || GENERIC_ALT_RE.test(current);
    let proposedAlt = current;

    if (needsAlt) {
      const stem = readableImageStem(c.imageSrc);
      const pageLabel =
        c.pageTitle.split(/[|–—-]/)[0]?.trim() ||
        humanizeSlug(c.pageUrl) ||
        property.name;
      const parts: string[] = [];
      if (stem) parts.push(stem);
      if (pageLabel && (!stem || !stem.toLowerCase().includes(pageLabel.toLowerCase()))) {
        parts.push(pageLabel);
      }
      if (property.name && !parts.join(" ").toLowerCase().includes(property.name.toLowerCase())) {
        parts.push(property.name);
      }
      proposedAlt = truncateAtWordBoundary(parts.join(" — ") || `${property.name} visual`, 125);
      if (/^(?:image|photo|picture|img|banner)$/i.test(proposedAlt)) {
        proposedAlt = truncateAtWordBoundary(`${property.name} — ${pageLabel}`, 125);
      }
    } else {
      proposedAlt = truncateAtWordBoundary(current, 125);
    }

    const recs: string[] = [];
    if (needsAlt) {
      recs.push("Add descriptive, accessible alt attribute grounded in page context");
    }
    if (c.width === null || c.height === null) {
      recs.push("Specify explicit width and height attributes to prevent layout shift (CLS)");
    }
    if (/\.(?:jpe?g|png)(?:\?|$)/i.test(c.imageSrc)) {
      recs.push("Serve WebP or AVIF format with responsive srcset");
    }
    if (c.fileSize !== null && c.fileSize > 200_000) {
      recs.push(`Compress image from ${Math.round(c.fileSize / 1024)} KB to under 150 KB`);
    }
    if (recs.length === 0) {
      recs.push("Maintain descriptive alt text and verify lazy-loading below the fold");
    }

    return imageOptimizationRowSchema.parse({
      pageUrl: c.pageUrl,
      imageSrc: c.imageSrc,
      currentAlt: c.currentAlt,
      proposedAlt,
      issue: c.issues.join("; "),
      recommendation: recs.join("; ") + ".",
    });
  });
}

export function parseImageOptimizationDraft(rawText: string): ImageOptimizationRowDraft[] {
  const parsed = extractJsonArray(rawText);
  if (!parsed) {
    throw new Error("Claude response did not contain a JSON array.");
  }

  return parsed.map((row) => imageOptimizationRowSchema.parse(row));
}

