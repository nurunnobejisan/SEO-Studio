import {
  calculatePixelWidth,
  getMetaDescPixelStatus,
  getTitlePixelStatus,
  META_DESC_PIXEL_LIMIT,
  TITLE_PIXEL_LIMIT,
  type PixelBudgetStatus,
} from "@/engine/pixelCalculator";
import { detectMixedLanguageTitle, isValidBcp47 } from "../i18n-seo/detect.ts";

export type RobotsIndexDirective = "index" | "noindex";
export type RobotsFollowDirective = "follow" | "nofollow";
export type TwitterCardType = "summary_large_image" | "summary";

export interface HreflangRow {
  lang: string;
  url: string;
}

/** Operator-authored locale copy; never machine-translated or auto-published. */
export interface MetaLanguageVariant {
  lang: string;
  title?: string;
  description?: string;
  url?: string;
}

export interface MetaVariantCheck {
  lang: string;
  titlePixel: number;
  descPixel: number;
  titleOverBudget: boolean;
  descOverBudget: boolean;
  mixedTitle: boolean;
  validTag: boolean;
}

export interface MetaTagInput {
  title: string;
  description: string;
  canonicalUrl: string;
  robotsIndex: RobotsIndexDirective;
  robotsFollow: RobotsFollowDirective;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: string;
  twitterCard: TwitterCardType;
  hreflangRows: HreflangRow[];
  /** Optional, opt-in localized variants (WS2). Absent = current behaviour. */
  languageVariants?: MetaLanguageVariant[];
}

export interface MetaTagCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  message: string;
}

export interface SerpTruncationResult {
  text: string;
  truncated: boolean;
  pixelWidth: number;
}

export interface MetaTagAnalysis {
  titleLength: number;
  titlePixel: {
    pixelWidth: number;
    remainingPx: number;
    percentage: number;
    status: PixelBudgetStatus;
    isOver: boolean;
  };
  descLength: number;
  descPixel: {
    pixelWidth: number;
    remainingPx: number;
    percentage: number;
    status: PixelBudgetStatus;
    isOver: boolean;
  };
  serpPreview: {
    title: SerpTruncationResult;
    description: SerpTruncationResult;
    displayUrl: string;
  };
  checks: MetaTagCheck[];
  variantChecks: MetaVariantCheck[];
  headHtml: string;
}

export function isAbsoluteHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function sanitizeSafeUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase().replace(/\s+/g, "");
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return "";
  }
  return trimmed;
}

export function escapeHtmlText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Truncates text to fit within `maxPx` according to `pixelCalculator.ts`,
 * appending `ellipsis` when truncated and preferring word boundaries.
 */
export function truncateToPixelWidth(
  text: string,
  maxPx: number,
  ellipsis: string = "…"
): SerpTruncationResult {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { text: "", truncated: false, pixelWidth: 0 };
  }
  const fullWidth = calculatePixelWidth(normalized);
  if (fullWidth <= maxPx) {
    return { text: normalized, truncated: false, pixelWidth: fullWidth };
  }

  const ellipsisWidth = calculatePixelWidth(ellipsis);
  const budget = Math.max(0, maxPx - ellipsisWidth);
  const chars = Array.from(normalized);
  let acc = "";
  let lastSpaceIndex = -1;

  for (const char of chars) {
    const candidate = acc + char;
    if (calculatePixelWidth(candidate) > budget) {
      break;
    }
    acc = candidate;
    if (char === " ") {
      lastSpaceIndex = acc.length - 1;
    }
  }

  const trimmedAtWord =
    lastSpaceIndex > Math.floor(acc.length * 0.5) ? acc.slice(0, lastSpaceIndex) : acc;
  const finalText = `${trimmedAtWord.trimEnd()}${ellipsis}`;
  return {
    text: finalText,
    truncated: true,
    pixelWidth: calculatePixelWidth(finalText),
  };
}

function findDuplicateWords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .match(/[\p{L}\p{N}]{2,}/gu);
  if (!tokens) return [];
  const counts = new Map<string, number>();
  const duplicates = new Set<string>();
  const ignored = new Set(["and", "the", "for", "with", "in", "at", "of", "on", "to", "by"]);
  for (const token of tokens) {
    if (ignored.has(token)) continue;
    const next = (counts.get(token) ?? 0) + 1;
    counts.set(token, next);
    if (next > 1) duplicates.add(token);
  }
  return Array.from(duplicates);
}

function hasAllCapsIssue(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const letters = trimmed.match(/\p{L}/gu) ?? [];
  if (letters.length >= 6 && trimmed === trimmed.toUpperCase() && trimmed !== trimmed.toLowerCase()) {
    return true;
  }
  // Check for 2+ consecutive 4+ letter ALL-CAPS words (shouting)
  const words = trimmed.split(/\s+/);
  let run = 0;
  for (const w of words) {
    const alpha = w.replace(/[^\p{L}]/gu, "");
    if (alpha.length >= 4 && alpha === alpha.toUpperCase() && alpha !== alpha.toLowerCase()) {
      run += 1;
      if (run >= 2) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

function formatSerpDisplayUrl(canonicalUrl: string): string {
  if (!isAbsoluteHttpUrl(canonicalUrl)) {
    return "https://example.com";
  }
  try {
    const parsed = new URL(canonicalUrl.trim());
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments.length > 0 ? `${parsed.origin} › ${segments.join(" › ")}` : parsed.origin;
  } catch {
    return "https://example.com";
  }
}

function matchesBrandInTitle(title: string, brandName?: string, propertyName?: string): {
  checked: boolean;
  matched: boolean;
  targetLabel: string;
} {
  const titleLower = title.toLowerCase();
  const cleanBrand = (brandName ?? "").trim();
  const cleanProp = (propertyName ?? "").trim();

  // "Independent" is a portfolio classification, not a literal brand token.
  const brandCandidate =
    cleanBrand && cleanBrand.toLowerCase() !== "independent" ? cleanBrand : cleanProp;
  if (!brandCandidate) {
    return { checked: false, matched: true, targetLabel: "" };
  }

  const brandParts = brandCandidate
    .split(/[\/|]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  const propMatched = cleanProp ? titleLower.includes(cleanProp.toLowerCase()) : false;
  const brandMatched = brandParts.some((part) => titleLower.includes(part.toLowerCase()));

  return {
    checked: true,
    matched: propMatched || brandMatched,
    targetLabel: brandCandidate,
  };
}

export function generateMetaHeadHtml(input: MetaTagInput): string {
  const lines: string[] = [];
  const title = input.title.trim();
  const description = input.description.trim();
  const canonical = sanitizeSafeUrl(input.canonicalUrl);
  const robots = `${input.robotsIndex}, ${input.robotsFollow}`;
  const ogTitle = (input.ogTitle.trim() || title).trim();
  const ogDesc = (input.ogDescription.trim() || description).trim();
  const ogImage = sanitizeSafeUrl(input.ogImage);
  const ogType = input.ogType.trim() || "website";
  const twitterCard = input.twitterCard || "summary_large_image";

  if (title) {
    lines.push(`<title>${escapeHtmlText(title)}</title>`);
  }
  if (description) {
    lines.push(`<meta name="description" content="${escapeHtmlAttr(description)}" />`);
  }
  lines.push(`<meta name="robots" content="${escapeHtmlAttr(robots)}" />`);

  if (canonical) {
    lines.push(`<link rel="canonical" href="${escapeHtmlAttr(canonical)}" />`);
  }

  lines.push(`<meta property="og:type" content="${escapeHtmlAttr(ogType)}" />`);
  if (ogTitle) {
    lines.push(`<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`);
  }
  if (ogDesc) {
    lines.push(`<meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />`);
  }
  if (canonical) {
    lines.push(`<meta property="og:url" content="${escapeHtmlAttr(canonical)}" />`);
  }
  if (ogImage) {
    lines.push(`<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`);
  }

  lines.push(`<meta name="twitter:card" content="${escapeHtmlAttr(twitterCard)}" />`);
  if (ogTitle) {
    lines.push(`<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`);
  }
  if (ogDesc) {
    lines.push(`<meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />`);
  }
  if (ogImage) {
    lines.push(`<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`);
  }

  const alternateRows = [
    ...input.hreflangRows.map((row) => ({ lang: row.lang, url: row.url })),
    ...(input.languageVariants ?? []).map((variant) => ({ lang: variant.lang, url: variant.url ?? "" })),
  ];
  const emittedAlternates = new Set<string>();
  for (const row of alternateRows) {
    const lang = row.lang.trim();
    const url = sanitizeSafeUrl(row.url);
    if (!lang || !url) continue;
    const key = `${lang}\u0000${url}`;
    if (emittedAlternates.has(key)) continue;
    emittedAlternates.add(key);
    lines.push(
      `<link rel="alternate" hreflang="${escapeHtmlAttr(lang)}" href="${escapeHtmlAttr(url)}" />`
    );
  }

  const declaredLanguages = (input.languageVariants ?? [])
    .map((variant) => variant.lang.trim())
    .filter((lang) => lang && isValidBcp47(lang));
  if (declaredLanguages.length > 0) {
    lines.push(
      `<meta http-equiv="content-language" content="${escapeHtmlAttr(
        [...new Set(declaredLanguages)].join(", ")
      )}" />`
    );
  }

  return lines.join("\n");
}

export function analyzeMetaTags(
  input: MetaTagInput,
  context?: { brandName?: string; propertyName?: string }
): MetaTagAnalysis {
  const title = input.title.trim();
  const description = input.description.trim();
  const titlePixel = getTitlePixelStatus(title);
  const descPixel = getMetaDescPixelStatus(description);
  const checks: MetaTagCheck[] = [];

  // 1. Title presence & pixel budget
  if (!title) {
    checks.push({
      id: "title-present",
      label: "Title tag",
      status: "fail",
      message: "Add a title tag (target <= 580px desktop width).",
    });
  } else if (titlePixel.isOver) {
    checks.push({
      id: "title-budget",
      label: "Title pixel width",
      status: "fail",
      message: `Title is ${titlePixel.pixelWidth}px (exceeds ${TITLE_PIXEL_LIMIT}px limit and will truncate).`,
    });
  } else if (titlePixel.status === "Warning") {
    checks.push({
      id: "title-budget",
      label: "Title pixel width",
      status: "warn",
      message: `Title is ${titlePixel.pixelWidth}px — close to the ${TITLE_PIXEL_LIMIT}px ceiling.`,
    });
  } else {
    checks.push({
      id: "title-budget",
      label: "Title pixel width",
      status: "pass",
      message: `Title fits cleanly at ${titlePixel.pixelWidth}px / ${TITLE_PIXEL_LIMIT}px (${title.length} chars).`,
    });
  }

  // 2. Meta description presence & pixel budget
  if (!description) {
    checks.push({
      id: "desc-present",
      label: "Meta description",
      status: "fail",
      message: "Add a meta description (target <= 920px desktop width).",
    });
  } else if (descPixel.isOver) {
    checks.push({
      id: "desc-budget",
      label: "Description pixel width",
      status: "fail",
      message: `Meta description is ${descPixel.pixelWidth}px (exceeds ${META_DESC_PIXEL_LIMIT}px limit).`,
    });
  } else if (descPixel.status === "Warning") {
    checks.push({
      id: "desc-budget",
      label: "Description pixel width",
      status: "warn",
      message: `Meta description is ${descPixel.pixelWidth}px — close to the ${META_DESC_PIXEL_LIMIT}px ceiling.`,
    });
  } else {
    checks.push({
      id: "desc-budget",
      label: "Description pixel width",
      status: "pass",
      message: `Meta description fits at ${descPixel.pixelWidth}px / ${META_DESC_PIXEL_LIMIT}px (${description.length} chars).`,
    });
  }

  // 3. Brand / property name present in title
  const brandCheck = matchesBrandInTitle(title, context?.brandName, context?.propertyName);
  if (brandCheck.checked) {
    checks.push({
      id: "brand-in-title",
      label: "Brand in title",
      status: brandCheck.matched ? "pass" : "warn",
      message: brandCheck.matched
        ? `Title references "${brandCheck.targetLabel}".`
        : `Active property/brand ("${brandCheck.targetLabel}") is missing from the title tag.`,
    });
  }

  // 4. Duplicate words in title
  const dupWords = findDuplicateWords(title);
  checks.push({
    id: "duplicate-words",
    label: "Duplicate title words",
    status: dupWords.length > 0 ? "warn" : "pass",
    message:
      dupWords.length > 0
        ? `Repeated word(s) in title: ${dupWords.join(", ")}. Consolidate for clarity.`
        : "No repeated content words in title.",
  });

  // 5. All-caps check
  const allCaps = hasAllCapsIssue(title) || hasAllCapsIssue(description);
  checks.push({
    id: "all-caps",
    label: "Capitalization",
    status: allCaps ? "warn" : "pass",
    message: allCaps
      ? "Avoid ALL-CAPS phrasing in title or meta description; use natural Title/Sentence case."
      : "No ALL-CAPS shouting detected.",
  });

  // 6. Canonical presence and absoluteness
  const canonicalTrimmed = input.canonicalUrl.trim();
  if (!canonicalTrimmed) {
    checks.push({
      id: "canonical",
      label: "Canonical URL",
      status: "warn",
      message: "Missing canonical URL. Set an absolute https:// canonical URL.",
    });
  } else if (!isAbsoluteHttpUrl(canonicalTrimmed)) {
    checks.push({
      id: "canonical",
      label: "Canonical URL",
      status: "fail",
      message: "Canonical URL must be an absolute http(s):// URL.",
    });
  } else {
    checks.push({
      id: "canonical",
      label: "Canonical URL",
      status: "pass",
      message: "Canonical URL is absolute.",
    });
  }

  // 7. OG image absoluteness
  const ogImgTrimmed = input.ogImage.trim();
  if (ogImgTrimmed) {
    checks.push({
      id: "og-image",
      label: "Open Graph image",
      status: isAbsoluteHttpUrl(ogImgTrimmed) ? "pass" : "fail",
      message: isAbsoluteHttpUrl(ogImgTrimmed)
        ? "og:image URL is absolute."
        : "og:image must be an absolute http(s):// URL for social crawlers.",
    });
  }

  // 8. Robots noindex advisory
  if (input.robotsIndex === "noindex") {
    checks.push({
      id: "robots-noindex",
      label: "Robots indexability",
      status: "warn",
      message: "Robots directive includes noindex — remove before publishing indexable pages.",
    });
  }

  // 9. Optional operator-authored locale variants — measured and read-only.
  const variantChecks: MetaVariantCheck[] = (input.languageVariants ?? []).map((variant, index) => {
    const lang = variant.lang.trim();
    const variantTitle = variant.title?.trim() ?? "";
    const variantDescription = variant.description?.trim() ?? "";
    const titleStatus = getTitlePixelStatus(variantTitle);
    const descStatus = getMetaDescPixelStatus(variantDescription);
    const mixedTitle = Boolean(detectMixedLanguageTitle(variantTitle, lang));
    const validTag = lang === "x-default" || isValidBcp47(lang);
    checks.push({
      id: `variant-${index}-title`,
      label: `${lang || "Unknown"} locale title`,
      status: !validTag || mixedTitle || titleStatus.isOver ? "fail" : "pass",
      message: !validTag
        ? `"${lang}" is not a valid BCP-47 tag (x-default is the wildcard).`
        : mixedTitle
          ? "Title mixes languages; ask the operator to keep one language per title."
          : `Measured ${titleStatus.pixelWidth}px / ${TITLE_PIXEL_LIMIT}px for ${lang}.`,
    });
    checks.push({
      id: `variant-${index}-description`,
      label: `${lang || "Unknown"} locale description`,
      status: descStatus.isOver ? "fail" : "pass",
      message: descStatus.isOver
        ? `${lang} description is ${descStatus.pixelWidth}px (exceeds ${META_DESC_PIXEL_LIMIT}px).`
        : `Measured ${descStatus.pixelWidth}px / ${META_DESC_PIXEL_LIMIT}px for ${lang}.`,
    });
    return {
      lang,
      titlePixel: titleStatus.pixelWidth,
      descPixel: descStatus.pixelWidth,
      titleOverBudget: titleStatus.isOver,
      descOverBudget: descStatus.isOver,
      mixedTitle,
      validTag,
    };
  });

  return {
    titleLength: title.length,
    titlePixel,
    descLength: description.length,
    descPixel,
    serpPreview: {
      title: truncateToPixelWidth(title || "Untitled Page", TITLE_PIXEL_LIMIT),
      description: truncateToPixelWidth(
        description || "Add a meta description to preview how this snippet appears in search results.",
        META_DESC_PIXEL_LIMIT
      ),
      displayUrl: formatSerpDisplayUrl(canonicalTrimmed),
    },
    checks,
    variantChecks,
    headHtml: generateMetaHeadHtml(input),
  };
}
