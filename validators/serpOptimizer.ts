/**
 * SEO Studio Templates — SERP Pixel-Width Optimizer
 * 
 * Provides:
 * - Proportional glyph pixel-width estimation for Google SERP typography (Arial / Roboto)
 * - Desktop Title limit validation (580px ceiling)
 * - Mobile Title limit validation (920px ceiling)
 * - Meta Description length & pixel evaluation (min 70 chars, 155-160 char guideline, 920px ceiling)
 * - Word-boundary-aware smart title trimming with brand suffix preservation / peel-off
 * - Actionable diagnostic warnings
 */

// Single source of truth for SERP widths: the Latin map is unchanged, and
// Bengali clusters now resolve to the measured generated table (WS2 PR 2b).
import { calculatePixelWidth } from "../src/engine/pixelCalculator.ts";
export { calculatePixelWidth };

export interface SerpValidationLimits {
  desktopTitleMaxPx: number;
  mobileTitleMaxPx: number;
  metaDescMinChars: number;
  metaDescMaxChars: number;
  metaDescMaxPx: number;
}

export const DEFAULT_SERP_LIMITS: SerpValidationLimits = {
  desktopTitleMaxPx: 580,
  mobileTitleMaxPx: 920,
  metaDescMinChars: 70,
  metaDescMaxChars: 160,
  metaDescMaxPx: 920
};

export interface SerpAnalysis {
  title: {
    raw: string;
    charCount: number;
    pixelWidth: number;
    desktopOverflow: boolean;
    mobileOverflow: boolean;
    truncatedTitle?: string;
  };
  metaDescription: {
    raw: string;
    charCount: number;
    pixelWidth: number;
    isTooShort: boolean;
    isTooLong: boolean;
    pixelOverflow: boolean;
  };
  warnings: string[];
}

/**
 * Smartly trims a title at a word boundary to fit within a target pixel width.
 * Preserves brand suffix if specified, or removes brand suffix first if keyword content is too long.
 */
export function smartTrimTitle(
  title: string,
  targetPx: number = 580,
  brandSuffix?: string
): string {
  const currentPx = calculatePixelWidth(title);
  if (currentPx <= targetPx) {
    return title;
  }

  let baseTitle = title;
  let suffix = "";

  if (brandSuffix && title.endsWith(brandSuffix)) {
    suffix = brandSuffix;
    baseTitle = title.slice(0, -brandSuffix.length).trim();
  }

  // If removing suffix alone fits target, return baseTitle
  if (suffix && calculatePixelWidth(baseTitle) <= targetPx) {
    return baseTitle;
  }

  // Trim word by word
  const words = baseTitle.split(/\s+/);
  let accumulated = "";

  for (const word of words) {
    const candidate = accumulated ? `${accumulated} ${word}` : word;
    const candidateWithEllipsis = `${candidate} ...`;
    const checkWidth = calculatePixelWidth(candidateWithEllipsis);

    if (checkWidth > targetPx) {
      break;
    }
    accumulated = candidate;
  }

  return accumulated ? `${accumulated} ...` : title.substring(0, 50) + " ...";
}

/**
 * Evaluates Title and Meta Description for SERP compliance.
 */
export function analyzeSerpSnippet(
  title: string,
  metaDescription: string,
  options: Partial<SerpValidationLimits> = {}
): SerpAnalysis {
  const limits: SerpValidationLimits = { ...DEFAULT_SERP_LIMITS, ...options };
  const warnings: string[] = [];

  const titlePx = calculatePixelWidth(title);
  const desktopTitleOverflow = titlePx > limits.desktopTitleMaxPx;
  const mobileTitleOverflow = titlePx > limits.mobileTitleMaxPx;

  if (desktopTitleOverflow) {
    warnings.push(
      `Title exceeds desktop SERP width (${titlePx}px > ${limits.desktopTitleMaxPx}px). Truncation will occur in Google search.`
    );
  }

  const descPx = calculatePixelWidth(metaDescription, 14);
  const descChars = metaDescription ? metaDescription.length : 0;
  const descTooShort = descChars > 0 && descChars < limits.metaDescMinChars;
  const descTooLong = descChars > limits.metaDescMaxChars;
  const descPixelOverflow = descPx > limits.metaDescMaxPx;

  if (descTooShort) {
    warnings.push(
      `Meta description is short (${descChars} chars < ${limits.metaDescMinChars} min). May fail to earn rich snippets.`
    );
  }
  if (descTooLong || descPixelOverflow) {
    warnings.push(
      `Meta description is long (${descChars} chars / ${descPx}px). Recommended: 155-160 chars / max ${limits.metaDescMaxPx}px.`
    );
  }

  return {
    title: {
      raw: title,
      charCount: title ? title.length : 0,
      pixelWidth: titlePx,
      desktopOverflow: desktopTitleOverflow,
      mobileOverflow: mobileTitleOverflow,
      truncatedTitle: desktopTitleOverflow ? smartTrimTitle(title, limits.desktopTitleMaxPx) : undefined
    },
    metaDescription: {
      raw: metaDescription,
      charCount: descChars,
      pixelWidth: descPx,
      isTooShort: descTooShort,
      isTooLong: descTooLong,
      pixelOverflow: descPixelOverflow
    },
    warnings
  };
}
