import {
  analyzeAndOptimizeHeadings,
  type RawExtractedHeading,
} from "@/core/heading-audit/analyzer";
import {
  evaluateImageAltAttribute,
  isDecorativeImageAttributes,
} from "@/core/image-audit/alt-rules";
import {
  getMetaDescPixelStatus,
  getTitlePixelStatus,
  META_DESC_PIXEL_LIMIT,
  TITLE_PIXEL_LIMIT,
} from "@/engine/pixelCalculator";
import { isAbsoluteHttpUrl } from "./meta-tags";

export type QuickAuditStatus = "pass" | "warn" | "fail";

export interface QuickAuditCheck {
  id: string;
  label: string;
  status: QuickAuditStatus;
  weight: number;
  earned: number;
  details: string;
  fix: string;
}

export interface QuickAuditReport {
  score: number;
  totalWeight: number;
  totalEarned: number;
  formula: string;
  summary: {
    passCount: number;
    warnCount: number;
    failCount: number;
    title: string;
    metaDescription: string;
    canonicalUrl: string;
    h1Count: number;
    totalImages: number;
    missingAltImages: number;
    jsonLdCount: number;
    invalidJsonLdCount: number;
    internalLinks: number;
    externalLinks: number;
  };
  checks: QuickAuditCheck[];
}

export const QUICK_AUDIT_FORMULA_TEXT =
  "Score = round((sum(weight × factor) / sum(weight)) × 100), where pass = 1.0, warn = 0.5, fail = 0.0";

export interface QuickAuditOptions {
  baseUrl?: string;
  parseDocument?: (html: string) => Document;
}

function defaultParseDocument(html: string): Document {
  if (typeof DOMParser === "undefined") {
    throw new Error("DOMParser is unavailable in this environment.");
  }
  return new DOMParser().parseFromString(html, "text/html");
}

function makeCheck(
  id: string,
  label: string,
  status: QuickAuditStatus,
  weight: number,
  details: string,
  fix: string
): QuickAuditCheck {
  const factor = status === "pass" ? 1 : status === "warn" ? 0.5 : 0;
  return {
    id,
    label,
    status,
    weight,
    earned: weight * factor,
    details,
    fix,
  };
}

function getMetaContent(doc: Document, attrName: "name" | "property", target: string): string {
  const lowerTarget = target.toLowerCase();
  const metas = Array.from(doc.querySelectorAll("meta"));
  for (const meta of metas) {
    const val = (meta.getAttribute(attrName) ?? "").trim().toLowerCase();
    if (val === lowerTarget) {
      return (meta.getAttribute("content") ?? "").trim();
    }
  }
  return "";
}

function resolveOrigin(baseUrl?: string, canonicalUrl?: string): string | null {
  for (const candidate of [baseUrl, canonicalUrl]) {
    if (candidate && isAbsoluteHttpUrl(candidate)) {
      try {
        return new URL(candidate.trim()).origin;
      } catch {
        // ignore invalid candidate
      }
    }
  }
  return null;
}

export function runQuickOnPageAudit(
  html: string,
  options: QuickAuditOptions = {}
): QuickAuditReport {
  const parseDoc = options.parseDocument ?? defaultParseDocument;
  const doc = parseDoc(html);
  const checks: QuickAuditCheck[] = [];

  // 1. Title present + pixel budget (weight: 15)
  const titleEl = doc.querySelector("title");
  const title = (titleEl?.textContent ?? "").replace(/\s+/g, " ").trim();
  const titlePixel = getTitlePixelStatus(title);
  if (!title) {
    checks.push(
      makeCheck(
        "title",
        "Title tag & pixel budget",
        "fail",
        15,
        "Missing <title> tag or title text is empty.",
        "Add a unique <title> under 580px (~50–60 characters)."
      )
    );
  } else if (titlePixel.isOver) {
    checks.push(
      makeCheck(
        "title",
        "Title tag & pixel budget",
        "warn",
        15,
        `Title is ${titlePixel.pixelWidth}px (${title.length} chars), exceeding ${TITLE_PIXEL_LIMIT}px desktop width.`,
        `Trim the title below ${TITLE_PIXEL_LIMIT}px to avoid desktop SERP truncation.`
      )
    );
  } else {
    checks.push(
      makeCheck(
        "title",
        "Title tag & pixel budget",
        "pass",
        15,
        `Present (${titlePixel.pixelWidth}px / ${TITLE_PIXEL_LIMIT}px, ${title.length} chars).`,
        "No action needed."
      )
    );
  }

  // 2. Meta description present + pixel budget (weight: 12)
  const metaDescription = getMetaContent(doc, "name", "description");
  const descPixel = getMetaDescPixelStatus(metaDescription);
  if (!metaDescription) {
    checks.push(
      makeCheck(
        "meta-description",
        "Meta description & pixel budget",
        "fail",
        12,
        "Missing <meta name=\"description\"> tag.",
        "Add a descriptive meta description under 920px (~145–155 characters)."
      )
    );
  } else if (descPixel.isOver || metaDescription.length < 70) {
    const reason = descPixel.isOver
      ? `${descPixel.pixelWidth}px exceeds ${META_DESC_PIXEL_LIMIT}px limit`
      : `short (${metaDescription.length} chars < 70)`;
    checks.push(
      makeCheck(
        "meta-description",
        "Meta description & pixel budget",
        "warn",
        12,
        `Meta description is ${reason}.`,
        "Target 145–155 characters and stay within 920px."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "meta-description",
        "Meta description & pixel budget",
        "pass",
        12,
        `Present (${descPixel.pixelWidth}px / ${META_DESC_PIXEL_LIMIT}px, ${metaDescription.length} chars).`,
        "No action needed."
      )
    );
  }

  // 3 & 4. Heading checks reusing src/core/heading-audit/analyzer.ts
  const headingNodes = Array.from(doc.querySelectorAll("h1, h2, h3, h4, h5, h6"));
  const rawHeadings: RawExtractedHeading[] = headingNodes.map((el, index) => ({
    tag: el.tagName.toUpperCase() as RawExtractedHeading["tag"],
    text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
    position: index + 1,
  }));

  const canonicalNode = Array.from(doc.querySelectorAll("link")).find((el) =>
    (el.getAttribute("rel") ?? "")
      .toLowerCase()
      .split(/\s+/)
      .includes("canonical")
  );
  const canonicalUrl = (canonicalNode?.getAttribute("href") ?? "").trim();
  const safePageUrl = isAbsoluteHttpUrl(options.baseUrl ?? "")
    ? options.baseUrl!.trim()
    : isAbsoluteHttpUrl(canonicalUrl)
      ? canonicalUrl
      : "https://example.com/";

  const headingAudit = analyzeAndOptimizeHeadings(rawHeadings, safePageUrl, title);

  // 3. Exactly one H1 (weight: 12)
  if (headingAudit.h1Count === 1) {
    checks.push(
      makeCheck(
        "single-h1",
        "Single H1 heading",
        "pass",
        12,
        "Page declares exactly 1 <h1> heading.",
        "No action needed."
      )
    );
  } else if (headingAudit.h1Count === 0) {
    checks.push(
      makeCheck(
        "single-h1",
        "Single H1 heading",
        "fail",
        12,
        "Missing <h1> element on page.",
        "Add a single descriptive <h1> matching the page's primary topic."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "single-h1",
        "Single H1 heading",
        "fail",
        12,
        `Found ${headingAudit.h1Count} <h1> elements.`,
        "Keep one primary <h1> and demote secondary headings to <h2>."
      )
    );
  }

  // 4. No skipped heading levels (weight: 8)
  if (rawHeadings.length === 0) {
    checks.push(
      makeCheck(
        "heading-hierarchy",
        "Heading level hierarchy",
        "warn",
        8,
        "No headings (H1–H6) detected in HTML.",
        "Structure content with an H1 followed by sequential H2/H3 sections."
      )
    );
  } else if (headingAudit.hasSkippedLevels) {
    checks.push(
      makeCheck(
        "heading-hierarchy",
        "Heading level hierarchy",
        "warn",
        8,
        "Heading levels skip intermediate hierarchy steps (e.g. H1 -> H3).",
        "Adjust heading tags so levels increase sequentially without skipping."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "heading-hierarchy",
        "Heading level hierarchy",
        "pass",
        8,
        `Checked ${rawHeadings.length} headings with no skipped levels.`,
        "No action needed."
      )
    );
  }

  // 5. Images without alt reusing src/core/image-audit/alt-rules.ts (weight: 10)
  const imgNodes = Array.from(doc.querySelectorAll("img"));
  let missingAltImages = 0;
  for (const img of imgNodes) {
    const hasAltAttr = img.hasAttribute("alt");
    const altVal = hasAltAttr ? img.getAttribute("alt") : null;
    const isDecorative = isDecorativeImageAttributes(
      altVal,
      img.getAttribute("role"),
      img.getAttribute("aria-hidden")
    );
    const evalResult = evaluateImageAltAttribute(altVal, isDecorative);
    if (evalResult.missingAlt) {
      missingAltImages += 1;
    }
  }
  if (imgNodes.length === 0) {
    checks.push(
      makeCheck(
        "images-alt",
        "Image alt attributes",
        "pass",
        10,
        "No <img> tags found in pasted HTML.",
        "No action needed."
      )
    );
  } else if (missingAltImages > 0) {
    checks.push(
      makeCheck(
        "images-alt",
        "Image alt attributes",
        "fail",
        10,
        `${missingAltImages} of ${imgNodes.length} image(s) are missing an alt attribute.`,
        "Add descriptive alt text to content images (or alt=\"\" for decorative images)."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "images-alt",
        "Image alt attributes",
        "pass",
        10,
        `All ${imgNodes.length} image(s) include an alt attribute.`,
        "No action needed."
      )
    );
  }

  // 6. Canonical present (weight: 10)
  if (!canonicalUrl) {
    checks.push(
      makeCheck(
        "canonical",
        "Canonical link",
        "fail",
        10,
        "Missing <link rel=\"canonical\"> tag.",
        "Add an absolute <link rel=\"canonical\" href=\"https://...\"> tag in <head>."
      )
    );
  } else if (!isAbsoluteHttpUrl(canonicalUrl)) {
    checks.push(
      makeCheck(
        "canonical",
        "Canonical link",
        "warn",
        10,
        `Canonical href "${canonicalUrl}" is relative or invalid.`,
        "Use a full https:// canonical URL including protocol and host."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "canonical",
        "Canonical link",
        "pass",
        10,
        `Canonical points to ${canonicalUrl}.`,
        "No action needed."
      )
    );
  }

  // 7. Robots noindex warning (weight: 8)
  const robotsContent = [
    getMetaContent(doc, "name", "robots"),
    getMetaContent(doc, "name", "googlebot"),
  ]
    .filter(Boolean)
    .join(", ")
    .toLowerCase();
  if (/\bnoindex\b/i.test(robotsContent)) {
    checks.push(
      makeCheck(
        "robots",
        "Robots indexability",
        "warn",
        8,
        `Robots meta contains noindex (${robotsContent}).`,
        "Remove noindex unless this page is intentionally excluded from search."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "robots",
        "Robots indexability",
        "pass",
        8,
        robotsContent ? `Robots directive: "${robotsContent}".` : "No noindex meta directive present.",
        "No action needed."
      )
    );
  }

  // 8. Viewport meta (weight: 7)
  const viewport = getMetaContent(doc, "name", "viewport");
  if (!viewport) {
    checks.push(
      makeCheck(
        "viewport",
        "Viewport meta tag",
        "fail",
        7,
        "Missing <meta name=\"viewport\"> tag.",
        "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />."
      )
    );
  } else if (!/width\s*=\s*device-width/i.test(viewport)) {
    checks.push(
      makeCheck(
        "viewport",
        "Viewport meta tag",
        "warn",
        7,
        `Viewport "${viewport}" does not specify width=device-width.`,
        "Include width=device-width in the viewport meta content."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "viewport",
        "Viewport meta tag",
        "pass",
        7,
        `Viewport configured (${viewport}).`,
        "No action needed."
      )
    );
  }

  // 9. html[lang] attribute (weight: 5)
  const langAttr = (doc.documentElement?.getAttribute("lang") ?? "").trim();
  if (!langAttr) {
    checks.push(
      makeCheck(
        "lang",
        "HTML lang attribute",
        "fail",
        5,
        "Missing lang attribute on <html>.",
        "Set <html lang=\"en\"> (or the page's primary BCP-47 language code)."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "lang",
        "HTML lang attribute",
        "pass",
        5,
        `HTML lang="${langAttr}".`,
        "No action needed."
      )
    );
  }

  // 10. JSON-LD blocks parse as valid JSON (weight: 5)
  const jsonLdScripts = Array.from(doc.querySelectorAll('script[type="application/ld+json" i]'));
  let invalidJsonLdCount = 0;
  for (const script of jsonLdScripts) {
    const raw = (script.textContent ?? "").trim();
    if (!raw) {
      invalidJsonLdCount += 1;
      continue;
    }
    try {
      JSON.parse(raw);
    } catch {
      invalidJsonLdCount += 1;
    }
  }
  if (invalidJsonLdCount > 0) {
    checks.push(
      makeCheck(
        "json-ld",
        "JSON-LD structured data",
        "fail",
        5,
        `${invalidJsonLdCount} of ${jsonLdScripts.length} JSON-LD block(s) failed JSON.parse.`,
        "Fix trailing commas, unescaped quotes, or syntax errors in JSON-LD script blocks."
      )
    );
  } else if (jsonLdScripts.length === 0) {
    checks.push(
      makeCheck(
        "json-ld",
        "JSON-LD structured data",
        "warn",
        5,
        "No <script type=\"application/ld+json\"> blocks found.",
        "Add valid Hotel, FAQPage, or BreadcrumbList JSON-LD structured data."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "json-ld",
        "JSON-LD structured data",
        "pass",
        5,
        `${jsonLdScripts.length} JSON-LD block(s) parsed as valid JSON.`,
        "No action needed."
      )
    );
  }

  // 11. OG tags present (weight: 5)
  const ogTitle = getMetaContent(doc, "property", "og:title");
  const ogDesc = getMetaContent(doc, "property", "og:description");
  const ogImage = getMetaContent(doc, "property", "og:image");
  const presentOg = [ogTitle && "og:title", ogDesc && "og:description", ogImage && "og:image"].filter(
    Boolean
  );
  if (presentOg.length === 0) {
    checks.push(
      makeCheck(
        "open-graph",
        "Open Graph tags",
        "fail",
        5,
        "No og:title, og:description, or og:image tags detected.",
        "Add og:title, og:description, and og:image meta tags for social sharing."
      )
    );
  } else if (presentOg.length < 3) {
    checks.push(
      makeCheck(
        "open-graph",
        "Open Graph tags",
        "warn",
        5,
        `Partial Open Graph coverage (${presentOg.join(", ")}).`,
        "Include all three core Open Graph tags: og:title, og:description, and og:image."
      )
    );
  } else {
    checks.push(
      makeCheck(
        "open-graph",
        "Open Graph tags",
        "pass",
        5,
        "Core Open Graph tags (og:title, og:description, og:image) are present.",
        "No action needed."
      )
    );
  }

  // 12. Internal vs external link counts (weight: 3)
  const siteOrigin = resolveOrigin(options.baseUrl, canonicalUrl);
  const anchorNodes = Array.from(doc.querySelectorAll("a[href]"));
  let internalLinks = 0;
  let externalLinks = 0;

  for (const anchor of anchorNodes) {
    const href = (anchor.getAttribute("href") ?? "").trim();
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) {
      continue;
    }
    if (isAbsoluteHttpUrl(href)) {
      if (siteOrigin) {
        try {
          if (new URL(href).origin === siteOrigin) {
            internalLinks += 1;
          } else {
            externalLinks += 1;
          }
        } catch {
          externalLinks += 1;
        }
      } else {
        externalLinks += 1;
      }
    } else {
      internalLinks += 1;
    }
  }

  checks.push(
    makeCheck(
      "links",
      "Internal & external links",
      internalLinks > 0 ? "pass" : "warn",
      3,
      `Found ${internalLinks} internal and ${externalLinks} external link(s)${siteOrigin ? ` relative to ${siteOrigin}` : " (provide Base URL for exact origin matching)"}.`,
      internalLinks > 0
        ? "No action needed."
        : "Add contextual internal links to key property or category pages."
    )
  );

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const totalEarned = checks.reduce((sum, c) => sum + c.earned, 0);
  const score = totalWeight > 0 ? Math.round((totalEarned / totalWeight) * 100) : 0;

  return {
    score,
    totalWeight,
    totalEarned,
    formula: QUICK_AUDIT_FORMULA_TEXT,
    summary: {
      passCount: checks.filter((c) => c.status === "pass").length,
      warnCount: checks.filter((c) => c.status === "warn").length,
      failCount: checks.filter((c) => c.status === "fail").length,
      title,
      metaDescription,
      canonicalUrl,
      h1Count: headingAudit.h1Count,
      totalImages: imgNodes.length,
      missingAltImages,
      jsonLdCount: jsonLdScripts.length,
      invalidJsonLdCount,
      internalLinks,
      externalLinks,
    },
    checks,
  };
}
