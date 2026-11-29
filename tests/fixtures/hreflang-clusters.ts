/**
 * Synthetic hreflang fixtures for WS2. Example domains only — no client URLs,
 * copy or measurements. Each cluster is a complete set of declared alternates.
 */

import type { HreflangPage } from "../../src/core/i18n-seo/index.ts";

const EN = "https://hotel.example.com/en/rooms";
const BN = "https://hotel.example.com/bn/rooms";
const DEFAULT = "https://hotel.example.com/rooms";
const ALL = [
  { lang: "en", href: EN },
  { lang: "bn", href: BN },
  { lang: "x-default", href: DEFAULT },
] as const;

export const HREFLANG_FIXTURES = {
  en: EN,
  bn: BN,
  xDefault: DEFAULT,
  /** Fully reciprocal cluster with self-references, canonicals and x-default. */
  good: [
    { url: EN, canonical: EN, alternates: ALL },
    { url: BN, canonical: BN, alternates: ALL },
    { url: DEFAULT, canonical: DEFAULT, alternates: ALL },
  ] satisfies HreflangPage[],
  /** `bn` does not link back to `en`. */
  missingReturn: [
    { url: EN, canonical: EN, alternates: ALL },
    { url: BN, canonical: BN, alternates: [{ lang: "bn", href: BN }] },
  ] satisfies HreflangPage[],
  /** Two languages, no wildcard. */
  noXDefault: [
    {
      url: EN,
      canonical: EN,
      alternates: [
        { lang: "en", href: EN },
        { lang: "bn", href: BN },
      ],
    },
  ] satisfies HreflangPage[],
  /** Underscore is not valid BCP-47. */
  invalidTag: [
    {
      url: EN,
      canonical: EN,
      alternates: [
        { lang: "en_US", href: EN },
        { lang: "bn", href: BN },
        { lang: "x-default", href: DEFAULT },
      ],
    },
  ] satisfies HreflangPage[],
  /** Canonical points at a URL absent from the alternates. */
  canonicalConflict: [
    {
      url: EN,
      canonical: "https://hotel.example.com/canonical-not-in-hreflang",
      alternates: ALL,
    },
  ] satisfies HreflangPage[],
  /** The page is missing its own alternate tag. */
  missingSelf: [
    {
      url: EN,
      canonical: null,
      alternates: [
        { lang: "bn", href: BN },
        { lang: "x-default", href: DEFAULT },
      ],
    },
  ] satisfies HreflangPage[],
  /** Same language declared twice with different targets. */
  duplicateLanguage: [
    {
      url: EN,
      canonical: EN,
      alternates: [
        { lang: "en", href: EN },
        { lang: "en", href: "https://hotel.example.com/en/rooms-v2" },
        { lang: "bn", href: BN },
        { lang: "x-default", href: DEFAULT },
      ],
    },
  ] satisfies HreflangPage[],
};
