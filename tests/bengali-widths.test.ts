/** WS2 PR 2b — measured Bengali widths, generated-table round trip and pixel budget. */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import {
  BENGALI_SAMPLE_PHRASES,
  FONT_PATH,
  measureWidths,
  outputs,
} from "../scripts/generate-bengali-widths.ts";
import {
  BENGALI_FONT_SHA256,
  BENGALI_MARK_DELTA_20PX,
  BENGALI_WIDTH_14PX,
  BENGALI_WIDTH_20PX,
} from "../src/engine/bengali-widths.generated.ts";
import {
  bengaliGraphemeWidth,
  containsBengali,
  graphemeSegments,
} from "../src/engine/bengali-widths.ts";
import {
  calculatePixelWidth,
  getMetaDescPixelStatus,
  getTitlePixelStatus,
} from "../src/engine/pixelCalculator.ts";
import { calculatePixelWidth as optimizerCalculatePixelWidth } from "../validators/serpOptimizer.ts";

/** Cluster widths are rounded to 0.01px; allow sub-pixel accumulation slack. */
function expectMeasured(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThan(1);
}

function canvasWidth(text: string, sizePx: 20 | 14): number {
  if (!GlobalFonts.registerFromPath(FONT_PATH, "Noto Sans Bengali")) {
    throw new Error("Could not register the pinned Bengali font for the recomputation test");
  }
  const ctx = createCanvas(1, 1).getContext("2d");
  ctx.font = `${sizePx}px "Noto Sans Bengali"`;
  return ctx.measureText(text).width;
}

describe("WS2 — generated Bengali width table", () => {
  it("round-trips the committed app and extension modules from the generator", () => {
    const measured = measureWidths();
    for (const output of outputs(measured)) {
      expect(readFileSync(output.path, "utf8")).toBe(output.content);
    }
  });

  it("pins the OFL font by SHA-256 so measurements cannot silently drift", () => {
    const digest = createHash("sha256").update(readFileSync(FONT_PATH)).digest("hex");
    expect(digest).toBe(BENGALI_FONT_SHA256);
  });

  it("measures every grapheme of real Bengali strings (no default-width guesses)", () => {
    for (const phrase of BENGALI_SAMPLE_PHRASES) {
      const graphemes = graphemeSegments(phrase);
      expect(graphemes.length).toBeGreaterThan(0);
      for (const grapheme of graphemes) {
        expect(BENGALI_WIDTH_20PX[grapheme]).toBeGreaterThanOrEqual(0);
        expect(BENGALI_WIDTH_14PX[grapheme]).toBeGreaterThanOrEqual(0);
        expect(bengaliGraphemeWidth(grapheme, 20)).toBe(BENGALI_WIDTH_20PX[grapheme]);
        expect(bengaliGraphemeWidth(grapheme, 14)).toBe(BENGALI_WIDTH_14PX[grapheme]);
      }
    }
  });

  it("composes an unseen cluster from measured components instead of a guessed 9px", () => {
    const cluster = "ক্কৗ"; // consonant conjunct + length mark, not in the sample corpus
    expect(BENGALI_WIDTH_20PX[cluster]).toBeUndefined();
    expect(bengaliGraphemeWidth(cluster, 20)).toBe(
      Math.round((BENGALI_WIDTH_20PX["ক্ক"]! + BENGALI_MARK_DELTA_20PX["ৗ"]!) * 100) / 100,
    );
    expect(bengaliGraphemeWidth(cluster, 20)).not.toBe(9);
  });
});

describe("WS2 — measured SERP pixel budget", () => {
  it("matches canvas measureText for whole Bengali strings at both SERP sizes", () => {
    for (const phrase of BENGALI_SAMPLE_PHRASES) {
      expectMeasured(calculatePixelWidth(phrase, 20), canvasWidth(phrase, 20));
      expectMeasured(calculatePixelWidth(phrase, 14), canvasWidth(phrase, 14));
    }
  });

  it("keeps the Latin width map and the optimizer bridge unchanged", () => {
    expect(calculatePixelWidth("WWWWWWWWWW")).toBe(170);
    expect(calculatePixelWidth("iiiiiiiiii")).toBe(40);
    expect(optimizerCalculatePixelWidth("WWWWWWWWWW")).toBe(170);
    expect(optimizerCalculatePixelWidth("আমাদের হোটেলে স্বাগতম")).toBe(
      calculatePixelWidth("আমাদের হোটেলে স্বাগতম"),
    );
  });

  it("reports over-budget Bengali titles and descriptions from measured widths", () => {
    const shortTitle = BENGALI_SAMPLE_PHRASES[0]!;
    const longTitle = BENGALI_SAMPLE_PHRASES[8]!.repeat(12);
    expect(containsBengali(shortTitle)).toBe(true);
    expect(containsBengali("Grand Hotel Dhaka")).toBe(false);
    expect(getTitlePixelStatus(shortTitle).isOver).toBe(false);
    expect(getTitlePixelStatus(longTitle).isOver).toBe(true);
    expectMeasured(getTitlePixelStatus(longTitle).pixelWidth, canvasWidth(longTitle, 20));

    const longDescription = BENGALI_SAMPLE_PHRASES[1]!.repeat(12);
    const meta = getMetaDescPixelStatus(longDescription);
    expect(meta.isOver).toBe(true);
    expectMeasured(meta.pixelWidth, canvasWidth(longDescription, 14));
  });
});
