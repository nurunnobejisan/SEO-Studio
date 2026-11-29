/**
 * Operator-authored localized metadata (WS2 PR 2c).
 *
 * Pure and deterministic: no network, no AI call, no translation and no
 * persistence. Every string here comes from the operator or from the fixed
 * template composed from operator-supplied factual fields (property name and
 * city). Nothing in this module publishes or mutates a client site.
 */

import {
  getMetaDescPixelStatus,
  getTitlePixelStatus,
  META_DESC_PIXEL_LIMIT,
  TITLE_PIXEL_LIMIT,
} from "../../engine/pixelCalculator.ts";
import { detectLanguage, detectMixedLanguageTitle, isValidBcp47 } from "./detect.ts";
import type { LanguageVariant } from "./types.ts";

export type LanguageVariantKey = keyof LanguageVariant;

/** BCP-47 tags used for generated variants (`banglish` is romanised Bengali). */
export const VARIANT_BCP47: Record<LanguageVariantKey, string> = {
  en: "en",
  bn: "bn",
  banglish: "bn-Latn",
};

export interface VariantHreflangInput {
  url?: string;
}

/** Build hreflang rows from operator-provided localized URLs, plus x-default. */
export function buildLocalizedHreflangRows(
  variants: Partial<Record<LanguageVariantKey, VariantHreflangInput>>,
  xDefaultUrl?: string
): Array<{ lang: string; url: string }> {
  const rows: Array<{ lang: string; url: string }> = [];
  for (const key of ["en", "bn", "banglish"] as const) {
    const url = variants[key]?.url?.trim();
    if (url && isAbsoluteHttpUrl(url)) rows.push({ lang: VARIANT_BCP47[key], url });
  }
  const fallback = xDefaultUrl?.trim();
  if (fallback && isAbsoluteHttpUrl(fallback)) rows.push({ lang: "x-default", url: fallback });
  return rows;
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export interface BnMetadataFacts {
  /** Operator-supplied only. No amenities, prices, ratings or traffic. */
  propertyName?: string | null;
  city?: string | null;
  /** Operator-reviewed copy takes precedence over the deterministic template. */
  title?: string | null;
  description?: string | null;
}

export interface BnMetadataCopy {
  title: string;
  description: string;
}

/**
 * Deterministic BN/Banglish metadata fallback used when no AI provider is
 * configured. Composes only supplied facts; returns `null` rather than
 * inventing a title or description.
 */
export function generateBnMetadata(
  facts: BnMetadataFacts,
  variant: "bn" | "banglish"
): BnMetadataCopy | null {
  const name = facts.propertyName?.trim() ?? "";
  const city = facts.city?.trim() ?? "";
  const isBn = variant === "bn";
  const title =
    facts.title?.trim() ||
    (name && city
      ? `${name} | ${city} ${isBn ? "হোটেল" : "hotel"}`
      : name
        ? `${name} | ${isBn ? "হোটেল" : "Hotel"}`
        : "");
  const description =
    facts.description?.trim() ||
    (name && city
      ? `${name} — ${city}${isBn ? "।" : "."}`
      : name
        ? `${name}${isBn ? "।" : "."}`
        : "");
  if (!title && !description) return null;
  return { title, description };
}

/**
 * JSON form used by the no-AI BN path and the eval candidate generator.
 * Returns `null` when the supplied facts cannot compose grounded copy; callers
 * must never substitute invented text.
 */
export function deterministicBnMetadataJson(
  facts: BnMetadataFacts,
  variant: "bn" | "banglish"
): string | null {
  const copy = generateBnMetadata(facts, variant);
  return copy ? JSON.stringify(copy) : null;
}

/** Deterministic validation for BN output: script, grounding-neutral and budgets. */
export function validateBnMetadata(copy: BnMetadataCopy, variant: "bn" | "banglish"): string[] {
  const failures: string[] = [];
  if (!copy.title.trim()) failures.push("Title is empty.");
  if (!copy.description.trim()) failures.push("Description is empty.");
  if (detectMixedLanguageTitle(copy.title, VARIANT_BCP47[variant])) {
    failures.push("Title mixes languages; keep it in one language.");
  }

  const titleScript = detectLanguage({ text: copy.title, htmlLang: VARIANT_BCP47[variant] }).script;
  if (variant === "bn" && titleScript !== "bengali") {
    failures.push("Bengali variant must use Bengali script in the title.");
  }
  if (variant === "banglish" && titleScript !== "latin") {
    failures.push("Banglish variant must use Latin-script romanised text.");
  }

  const titleBudget = getTitlePixelStatus(copy.title);
  if (titleBudget.isOver) {
    failures.push(`Title exceeds the measured ${TITLE_PIXEL_LIMIT}px SERP budget.`);
  }
  const descBudget = getMetaDescPixelStatus(copy.description);
  if (descBudget.isOver) {
    failures.push(`Description exceeds the measured ${META_DESC_PIXEL_LIMIT}px SERP budget.`);
  }
  return failures;
}

/** Validate a language tag before it is emitted as hreflang / `inLanguage`. */
export function isSupportedLanguageTag(tag: string): boolean {
  return isValidBcp47(tag);
}
