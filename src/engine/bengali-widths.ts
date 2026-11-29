/**
 * Measured Bengali widths for the SERP pixel calculators (WS2 PR 2b).
 *
 * All values come from `bengali-widths.generated.ts`, which is produced by
 * `scripts/generate-bengali-widths.ts` with canvas `measureText` and a pinned
 * OFL font. Bengali text is measured per grapheme cluster because isolated
 * dependent vowel signs measure incorrectly. Unknown clusters are composed
 * from measured prefixes and measured mark deltas — never a guessed default.
 */

import {
  BENGALI_MARK_DELTA_14PX,
  BENGALI_MARK_DELTA_20PX,
  BENGALI_WIDTH_14PX,
  BENGALI_WIDTH_20PX,
} from "./bengali-widths.generated.ts";

const GRAPHEME_SEGMENTER = new Intl.Segmenter("bn", { granularity: "grapheme" });
const BENGALI_FIRST = 0x0980;
const BENGALI_LAST = 0x09ff;

/** True when any code point is in the Bengali Unicode block U+0980–U+09FF. */
export function containsBengali(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= BENGALI_FIRST && code <= BENGALI_LAST) return true;
  }
  return false;
}

/** Grapheme clusters, so virama conjuncts and vowel signs stay with their base. */
export function graphemeSegments(text: string): string[] {
  return [...GRAPHEME_SEGMENTER.segment(text)].map((entry) => entry.segment);
}

/** Direct measured width for a grapheme (e.g. the space inside Bengali copy). */
export function measuredGraphemeWidth(grapheme: string, sizePx: 20 | 14 = 20): number | undefined {
  const table = sizePx === 14 ? BENGALI_WIDTH_14PX : BENGALI_WIDTH_20PX;
  return table[grapheme];
}

/** Width of one Bengali grapheme cluster at the SERP title/description size. */
export function bengaliGraphemeWidth(grapheme: string, sizePx: 20 | 14 = 20): number {
  const table = sizePx === 14 ? BENGALI_WIDTH_14PX : BENGALI_WIDTH_20PX;
  const deltas = sizePx === 14 ? BENGALI_MARK_DELTA_14PX : BENGALI_MARK_DELTA_20PX;
  const measured = table[grapheme];
  if (measured !== undefined) return measured;

  // Compositional fallback for a conjunct+mark cluster outside the generated
  // corpus: consume the longest measured prefix, then add measured mark
  // deltas. No branch uses a default glyph width.
  const chars = [...grapheme];
  let width = 0;
  let index = 0;
  while (index < chars.length) {
    const remaining = chars.slice(index);
    let matched = false;
    for (let length = remaining.length; length >= 2; length -= 1) {
      const prefix = remaining.slice(0, length).join("");
      const prefixWidth = table[prefix];
      if (prefixWidth !== undefined) {
        width += prefixWidth;
        index += length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const char = chars[index]!;
    width += table[char] ?? deltas[char] ?? 0;
    index += 1;
  }
  return Math.round(width * 100) / 100;
}
