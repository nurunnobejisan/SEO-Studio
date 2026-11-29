/**
 * Generates measured Bengali SERP glyph widths (WS2 PR 2b).
 *
 * Font: Noto Sans Bengali (OFL-1.1), pinned in `assets/fonts/`. The table is
 * measured with @napi-rs/canvas `measureText` — no widths are guessed. Widths
 * are per *grapheme cluster*, not per code point: isolated Bengali dependent
 * vowel signs and virama conjuncts measure incorrectly, while the sum of
 * measured grapheme clusters equals the measured whole string.
 *
 *   npm run widths:generate   # rewrite both generated modules
 *   npm run widths:check      # verify the committed modules are current
 *
 * The same generator writes the app and extension modules so the two bundles
 * cannot drift. Output is deterministic (no timestamps) and contains no
 * client data — all sample phrases are generic hotel-domain Bengali.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

export const FONT_PATH = join(ROOT, "assets/fonts/NotoSansBengali-Variable.ttf");
export const FONT_FAMILY = "Noto Sans Bengali";
export const FONT_STACK = '"Noto Sans Bengali", Arial, sans-serif';
export const TITLE_FONT_SIZE_PX = 20;
export const META_FONT_SIZE_PX = 14;
export const GENERATOR_VERSION = 1;

/** Generic, synthetic copy used to seed real-world conjuncts. No client data. */
export const BENGALI_SAMPLE_PHRASES = [
  "আমাদের হোটেলে স্বাগতম",
  "বাংলাদেশের সেরা হোটেল বুকিং",
  "আপনার ভ্রমণের জন্য সেরা অফার",
  "আন্তর্জাতিক মানের হোটেল",
  "সরাসরি বুকিংয়ের সুবিধা",
  "শয়নকক্ষ এবং বাথরুম",
  "কাছাকাছি রেস্টুরেন্ট",
  "দাম এবং সুবিধা",
  "বাংলা হোটেল",
  "জ্ঞান বিজ্ঞান ক্ষেত্র",
] as const;

const VIRAMA = String.fromCodePoint(0x09cd);

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

function chars(codes: number[]): string[] {
  return codes.map((code) => String.fromCodePoint(code));
}

/** Consonants (including khanda-ta and the yya/rri/vocalic variants). */
const CONSONANTS = chars([
  ...range(0x0995, 0x09a8),
  ...range(0x09aa, 0x09b0),
  0x09b2,
  ...range(0x09b6, 0x09b9),
  0x09ce,
  0x09dc,
  0x09dd,
  0x09df,
]);

const INDEPENDENT_VOWELS = chars([
  ...range(0x0985, 0x098c),
  0x098f,
  0x0990,
  ...range(0x0993, 0x0998),
  0x099c,
  0x099d,
]);

/** Candrabindu, anusvara, visarga, nukta, dependent vowels, virama, length mark. */
const MARKS = chars([
  0x0981,
  0x0982,
  0x0983,
  0x09bc,
  ...range(0x09be, 0x09c4),
  0x09c7,
  0x09c8,
  0x09cb,
  0x09cc,
  VIRAMA.codePointAt(0)!,
  0x09d7,
]);

/**
 * Bengali digits, danda, currency marks and block punctuation, plus ASCII
 * spaces/digits/punctuation: they must use the same measured font metrics when
 * they appear inside Bengali copy (the Latin map's 5px space is not measured).
 */
const STANDALONE = [
  " ",
  ...chars([0x21, 0x22, 0x27, 0x28, 0x29, 0x2c, 0x2d, 0x2e, 0x3a, 0x3b, 0x3f]),
  ...chars(range(0x30, 0x39)),
  ...chars([
    0x0964,
    0x0965,
    ...range(0x09e6, 0x09ef),
    0x09f2,
    0x09f3,
    ...range(0x09f4, 0x09fa),
    ...range(0x09fb, 0x09ff),
  ]),
];

/** Deterministic code-point ordering (independent of host ICU locale). */
export function byCodePoint(a: string, b: string): number {
  const left = [...a].map((char) => char.codePointAt(0)!);
  const right = [...b].map((char) => char.codePointAt(0)!);
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    if (left[index] !== right[index]) return left[index]! - right[index]!;
  }
  return left.length - right.length;
}

/**
 * Measured corpus: every base, base+mark and consonant conjunct, plus the
 * conjunct+mark clusters that occur in the synthetic sample phrases. An
 * unseen cluster is resolved from measured components at lookup time, never
 * from a guessed default width.
 */
export function clusterCorpus(): string[] {
  const clusters = new Set<string>();
  for (const base of CONSONANTS) {
    clusters.add(base);
    for (const mark of MARKS) clusters.add(base + mark);
    for (const second of CONSONANTS) clusters.add(base + VIRAMA + second);
  }
  for (const vowel of INDEPENDENT_VOWELS) {
    clusters.add(vowel);
    for (const mark of MARKS) clusters.add(vowel + mark);
  }
  for (const standalone of STANDALONE) clusters.add(standalone);

  const segmenter = new Intl.Segmenter("bn", { granularity: "grapheme" });
  for (const phrase of BENGALI_SAMPLE_PHRASES) {
    for (const { segment } of segmenter.segment(phrase)) clusters.add(segment);
  }
  return [...clusters].sort(byCodePoint);
}

export interface MeasuredWidths {
  fontSha256: string;
  clusterCount: number;
  widths: {
    20: Record<string, number>;
    14: Record<string, number>;
  };
  /** Contextual advance added by a mark, measured as `ক+mark − ক`; never guessed. */
  markDeltas: {
    20: Record<string, number>;
    14: Record<string, number>;
  };
}

/** Measure the complete corpus with the pinned font at both SERP sizes. */
export function measureWidths(): MeasuredWidths {
  const fontBytes = readFileSync(FONT_PATH);
  const fontSha256 = createHash("sha256").update(fontBytes).digest("hex");
  if (!GlobalFonts.registerFromPath(FONT_PATH, FONT_FAMILY)) {
    throw new Error(`Could not register pinned font: ${FONT_PATH}`);
  }

  const ctx = createCanvas(1, 1).getContext("2d");
  const clusters = clusterCorpus();
  const widths = { 20: {} as Record<string, number>, 14: {} as Record<string, number> };
  const markDeltas = { 20: {} as Record<string, number>, 14: {} as Record<string, number> };
  const round = (value: number) => Math.round(value * 100) / 100;

  for (const size of [TITLE_FONT_SIZE_PX, META_FONT_SIZE_PX] as const) {
    ctx.font = `${size}px "${FONT_FAMILY}"`;
    const baseWidth = ctx.measureText("ক").width;
    for (const cluster of clusters) widths[size][cluster] = round(ctx.measureText(cluster).width);
    for (const mark of MARKS) {
      markDeltas[size][mark] = round(ctx.measureText("ক" + mark).width - baseWidth);
    }
  }

  return { fontSha256, clusterCount: clusters.length, widths, markDeltas };
}

function entries(record: Record<string, number>): string {
  return Object.entries(record)
    .sort(([a], [b]) => byCodePoint(a, b))
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${value.toFixed(2)},`)
    .join("\n");
}

/** Render the two identical generated modules (app and extension bundles). */
export function renderGeneratedModule(measured: MeasuredWidths): string {
  return `/**
 * GENERATED by scripts/generate-bengali-widths.ts — do not edit by hand.
 * Font: ${FONT_FAMILY} (OFL-1.1), sha256=${measured.fontSha256}
 * Stack: ${FONT_STACK}; sizes: ${TITLE_FONT_SIZE_PX}px title, ${META_FONT_SIZE_PX}px description.
 * ${measured.clusterCount} measured grapheme clusters; no guessed widths.
 * Regenerate with \`npm run widths:generate\`; verify with \`npm run widths:check\`.
 */
export const BENGALI_FONT_STACK = ${JSON.stringify(FONT_STACK)};
export const BENGALI_FONT_SHA256 = ${JSON.stringify(measured.fontSha256)};

export const BENGALI_WIDTH_20PX: Readonly<Record<string, number>> = {
${entries(measured.widths[20])}
};

export const BENGALI_WIDTH_14PX: Readonly<Record<string, number>> = {
${entries(measured.widths[14])}
};

export const BENGALI_MARK_DELTA_20PX: Readonly<Record<string, number>> = {
${entries(measured.markDeltas[20])}
};

export const BENGALI_MARK_DELTA_14PX: Readonly<Record<string, number>> = {
${entries(measured.markDeltas[14])}
};
`;
}

interface Output {
  path: string;
  content: string;
}

export function outputs(measured: MeasuredWidths): Output[] {
  const content = renderGeneratedModule(measured);
  return [
    { path: join(ROOT, "src/engine/bengali-widths.generated.ts"), content },
    { path: join(ROOT, "chrome-extension/src/utils/bengali-widths.generated.ts"), content },
  ];
}

function main(): void {
  const check = process.argv.includes("--check");
  const measured = measureWidths();
  let failed = false;
  for (const output of outputs(measured)) {
    if (check) {
      const current = readFileSync(output.path, "utf8");
      if (current !== output.content) {
        console.error(`Stale generated module: ${output.path}`);
        failed = true;
      }
      continue;
    }
    mkdirSync(dirname(output.path), { recursive: true });
    writeFileSync(output.path, output.content, "utf8");
    console.log(`Wrote ${output.path} (${measured.clusterCount} measured clusters)`);
  }
  if (failed) process.exitCode = 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
