/**
 * Regenerates the single timing data file (src/scenes.ts) and the caption data
 * from the voiceover:
 *
 *   1. `npm run transcribe`        -> scripts/whisper-aligned.json (word tokens)
 *   2. `npm run detect:pauses`     -> scripts/vo-pauses.json (ffmpeg silencedetect)
 *   3. `npm run build:data`        -> src/scenes.ts + caption JSON files
 *
 * A VO change only requires re-running those commands; no scene component
 * should contain its own hard-coded timings.
 */
import fs from 'node:fs';
import path from 'node:path';

type Token = {text: string; start: number; punctuation: boolean};
type VoWord = {text: string; start: number; end: number};
type ScriptWord = {text: string; start: number; end: number};
type CaptionWord = {text: string; startMs: number; endMs: number};
type Sentence = {text: string; words: ScriptWord[]; start: number; end: number};
type Caption = {
  text: string;
  startMs: number;
  endMs: number;
  words: CaptionWord[];
  lines: number[][];
};

const root = process.cwd();
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const scriptText = fs.readFileSync(path.join(root, 'scripts', 'script.txt'), 'utf8').trim();
const whisper = read('scripts/whisper-aligned.json');
const pauses = read('scripts/vo-pauses.json') as Array<{start: number; end: number; duration: number}>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const normalizeChar = (value: string) => {
  const c = value.toLowerCase();
  if (c === 'τ') return 't';
  return /[a-z0-9]/.test(c) ? c : null;
};

// ---- 1. Flatten Whisper's DTW (token-level) timestamps --------------------
const tokens: Token[] = [];
for (const segment of whisper.transcription as Array<{
  tokens: Array<{text: string; t_dtw: number}>;
}>) {
  for (const token of segment.tokens) {
    const text = token.text.trim();
    if (!text || text.startsWith('[_')) continue;
    const start = token.t_dtw * 10;
    if (!Number.isFinite(start) || start < 0) continue;
    tokens.push({text, start, punctuation: /^[\p{P}\p{S}\s]+$/u.test(text)});
  }
}

const words: Array<{text: string; start: number; lastToken: number; end: number}> = [];
for (const token of tokens) {
  if (token.punctuation) continue;
  words.push({text: token.text, start: token.start, lastToken: token.start, end: token.start + 80});
}

const lastSpeech = Math.max(...words.map((word) => word.start)) + 400;
words.forEach((word, index) => {
  const nextStart = index + 1 < words.length ? words[index + 1].start : lastSpeech;
  let end = Math.max(word.lastToken + 60, Math.min(nextStart - 10, word.lastToken + 400));
  const pause = pauses.find(
    (p) => p.start * 1000 >= word.start - 50 && p.start * 1000 <= nextStart + 50 && p.duration >= 0.12,
  );
  if (pause) end = Math.max(word.lastToken + 60, Math.min(end, pause.start * 1000));
  word.end = Math.max(word.start + 40, Math.min(end, nextStart - 10));
});

// ---- 2. Character-level DTW: canonical script <-> Whisper tokens ----------
const sentences: Sentence[] = scriptText
  .split(/(?<=[.!?])\s+/)
  .map((text) => text.trim())
  .filter(Boolean)
  .map((text) => ({
    text,
    words: text.split(/\s+/).map((word) => ({text: word, start: 0, end: 0})),
    start: 0,
    end: 0,
  }));

const canonChars: Array<{ch: string; sentence: number; word: number}> = [];
sentences.forEach((sentence, si) =>
  sentence.words.forEach((word, wi) => {
    for (const raw of word.text) {
      const ch = normalizeChar(raw);
      if (ch) canonChars.push({ch, sentence: si, word: wi});
    }
  }),
);
const tokenChars: Array<{ch: string; word: number}> = [];
words.forEach((word, wi) => {
  for (const raw of word.text) {
    const ch = normalizeChar(raw);
    if (ch) tokenChars.push({ch, word: wi});
  }
});

const n = canonChars.length;
const m = tokenChars.length;
const gap = 0.55;
const dp = new Float64Array((n + 1) * (m + 1));
dp.fill(Number.POSITIVE_INFINITY);
dp[0] = 0;
const at = (i: number, j: number) => dp[i * (m + 1) + j];
const setAt = (i: number, j: number, value: number) => {
  dp[i * (m + 1) + j] = value;
};
for (let i = 1; i <= n; i++) {
  for (let j = 1; j <= m; j++) {
    const sub = canonChars[i - 1].ch === tokenChars[j - 1].ch ? 0 : 1;
    setAt(i, j, Math.min(at(i - 1, j) + gap, at(i, j - 1) + gap, at(i - 1, j - 1) + sub));
  }
}

const wordTokenIndices: number[][][] = sentences.map((sentence) => sentence.words.map(() => [] as number[]));
let i = n;
let j = m;
while (i > 0 && j > 0) {
  const sub = canonChars[i - 1].ch === tokenChars[j - 1].ch ? 0 : 1;
  const best = Math.min(at(i - 1, j) + gap, at(i, j - 1) + gap, at(i - 1, j - 1) + sub);
  if (best === at(i - 1, j - 1) + sub) {
    if (sub === 0) {
      const location = canonChars[i - 1];
      wordTokenIndices[location.sentence][location.word].push(tokenChars[j - 1].word);
    }
    i--;
    j--;
  } else if (best === at(i - 1, j) + gap) {
    i--;
  } else {
    j--;
  }
}

// Assign each script word the time span of its aligned Whisper tokens.
sentences.forEach((sentence, si) => {
  sentence.words.forEach((word, wi) => {
    const indices = [...new Set(wordTokenIndices[si][wi])].sort((a, b) => a - b);
    const times = indices.map((index) => words[index]);
    if (times.length) {
      word.start = Math.min(...times.map((t) => t.start));
      word.end = Math.max(...times.map((t) => t.end));
    }
  });
  // Interpolate any word Whisper skipped, then enforce monotonic timing.
  sentence.words.forEach((word, wi) => {
    if (word.end <= word.start) {
      const previous = sentence.words[wi - 1];
      const next = sentence.words[wi + 1];
      word.start = previous ? previous.end : next ? next.start - 200 : 0;
      word.end = next ? Math.max(word.start + 40, next.start - 10) : word.start + 300;
    }
    const previous = sentence.words[wi - 1];
    if (previous) {
      word.start = Math.max(word.start, previous.end - 10);
      word.end = Math.max(word.end, word.start + 40);
    }
  });
  sentence.start = sentence.words[0].start;
  sentence.end = sentence.words[sentence.words.length - 1].end;
  // Snap sentence boundaries to the measured pause after the last word.
  const trailingPause = pauses.find(
    (p) => p.start * 1000 >= sentence.end - 30 && p.start * 1000 <= sentence.end + 350,
  );
  if (trailingPause) sentence.end = Math.max(sentence.end, trailingPause.start * 1000);
});

const voEnd = round2(Math.max(...sentences.map((sentence) => sentence.end)) / 1000);

// ---- 3. Captions: sentence/clause chunks, max two lines of ~42 chars ------
const MAX_LINE = 42;
const MAX_CUE = MAX_LINE * 2;

const splitClauses = (text: string): string[] => {
  const parts = text.split(/(?<=[,;:])\s+|(?<=\S)\s+—\s+/);
  return parts.map((part, index) => {
    if (index < parts.length - 1 && !/[,;:]$/.test(part) && /—/.test(text.slice(part.length, part.length + 3))) {
      return `${part} —`;
    }
    return part;
  });
};

const makeCues = (sentence: Sentence, sentenceIndex: number): {cue: Caption; index: number}[] => {
  const chunks: string[] = [];
  if (sentence.text.length <= MAX_CUE) {
    chunks.push(sentence.text);
  } else {
    let current = '';
    for (const clause of splitClauses(sentence.text)) {
      const candidate = current ? `${current} ${clause}` : clause;
      if (current && candidate.length > MAX_CUE) {
        chunks.push(current);
        current = clause;
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);
  }

  const output: {cue: Caption; index: number}[] = [];
  let consumed = 0;
  for (const chunk of chunks) {
    const chunkWords = sentence.words.slice(consumed, consumed + chunk.split(/\s+/).length);
    consumed += chunkWords.length;
    if (!chunkWords.length) continue;

    const lines: number[][] = [[]];
    let lineChars = 0;
    chunkWords.forEach((word, wi) => {
      const length = word.text.length + 1;
      if (lineChars + length > MAX_LINE && lines[lines.length - 1].length) {
        lines.push([]);
        lineChars = 0;
      }
      lines[lines.length - 1].push(wi);
      lineChars += length;
    });

    // Prefer a clause punctuation boundary when the second line would be a
    // tiny orphan (e.g. "... — nothing" / "less.").
    if (lines.length === 2) {
      const secondLength = lines[1].reduce((sum, wi) => sum + chunkWords[wi].text.length + 1, 0);
      if (secondLength < 14) {
        const candidates = chunkWords
          .map((word, wi) => ({wi, length: chunkWords.slice(0, wi + 1).reduce((sum, w) => sum + w.text.length + 1, 0)}))
          .filter(({wi, length}) => wi < chunkWords.length - 1 && /[,;:—]$/.test(chunkWords[wi].text) && length <= MAX_LINE);
        if (candidates.length) {
          const splitAt = candidates[candidates.length - 1].wi + 1;
          lines.splice(0, lines.length, chunkWords.map((_, wi) => wi).slice(0, splitAt), chunkWords.map((_, wi) => wi).slice(splitAt));
        }
      }
    }

    // Fallback: if a clause still needs three lines, split at the closest
    // word boundary so two lines are always enough.
    if (lines.length > 2) {
      const half = Math.ceil(chunkWords.length / 2);
      const first = chunkWords.slice(0, half);
      const second = chunkWords.slice(half);
      output.push({
        index: sentenceIndex,
        cue: buildCue(first, [first.map((_, wi) => wi)]),
      });
      output.push({
        index: sentenceIndex,
        cue: buildCue(second, [second.map((_, wi) => wi)]),
      });
      continue;
    }

    output.push({index: sentenceIndex, cue: buildCue(chunkWords, lines)});
  }
  return output;
};

const buildCue = (wordsInCue: ScriptWord[], lines: number[][]): Caption => {
  const captionWords: CaptionWord[] = wordsInCue.map((word) => ({
    text: word.text,
    startMs: Math.round(word.start),
    endMs: Math.round(word.end),
  }));
  captionWords.forEach((word, wi) => {
    const previous = captionWords[wi - 1];
    if (previous) word.startMs = Math.max(word.startMs, previous.endMs);
    word.endMs = Math.max(word.endMs, word.startMs + 60);
  });
  const startMs = captionWords[0].startMs;
  const endMs = captionWords[captionWords.length - 1].endMs;
  return {
    text: wordsInCue.map((word) => word.text).join(' '),
    startMs,
    endMs,
    words: captionWords,
    lines,
  };
};

const captions: Caption[] = [];
sentences.forEach((sentence, index) => {
  for (const {cue} of makeCues(sentence, index)) captions.push(cue);
});

// ---- 4. Scenes: derive each boundary from the VO sentences ---------------
const SCENE_GROUPS = [
  [0],
  [1, 2, 3, 4, 5, 6],
  [7, 8, 9, 10, 11],
  [12, 13],
  [14, 15],
  [16, 17],
  [18, 19],
  [20, 21, 22],
];
// The end card starts at the first measured pause after the final sentence,
// and is held for 5+ seconds so the full card is visible for at least 4s.
const endCardStart = voEnd;
const durationSeconds = Math.ceil((voEnd + 5.2) * 10) / 10;

const sceneRows = SCENE_GROUPS.map((group, index) => {
  const first = sentences[group[0]];
  const last = sentences[group[group.length - 1]];
  const next = SCENE_GROUPS[index + 1] ? sentences[SCENE_GROUPS[index + 1][0]] : null;
  const speechStart = round2(first.start / 1000);
  const speechEnd = round2(last.end / 1000);
  const from = index === 0 ? 0 : round2(Math.max(0, speechStart - 0.2));
  const to = next ? round2(Math.max(0, next.start / 1000 - 0.2)) : endCardStart;
  return {id: `S${index}`, speechStart, speechEnd, from, to};
});
sceneRows.push({
  id: 'S8',
  speechStart: voEnd,
  speechEnd: voEnd,
  from: endCardStart,
  to: durationSeconds,
});

const speechWindows: Array<{start: number; end: number}> = [];
for (const sentence of sentences) {
  const start = round2(sentence.start / 1000);
  const end = round2(sentence.end / 1000);
  const last = speechWindows[speechWindows.length - 1];
  if (last && start - last.end < 0.25) last.end = Math.max(last.end, end);
  else speechWindows.push({start, end});
}

const ts = (seconds: number) => round2(seconds * 1000);
const generated = `// Generated by \`npm run build:data\`. Do not edit by hand.
// Source: Whisper large-v3 token timestamps + ffmpeg silencedetect pauses.
// Regenerate after replacing public/voice-clean.m4a or scripts/script.txt.

export const FPS = 30;
export const VO_END = ${voEnd};
export const DURATION_SECONDS = ${durationSeconds};
export const DURATION_FRAMES = Math.round(DURATION_SECONDS * FPS);

/** Bottom strip reserved for captions, in CSS pixels. */
export const CAPTION_ZONE_HEIGHT = 300;
export const CAPTION_ZONE_HEIGHT_SQUARE = 250;

export type VoPause = {start: number; end: number; duration: number};
/** Measured silences (seconds) in the voiceover. */
export const VO_PAUSES: VoPause[] = ${JSON.stringify(
  pauses.map((p) => ({start: round2(p.start), end: round2(p.end), duration: round2(p.duration)})),
  null,
  2,
)};

export type VoSentence = {
  id: string;
  text: string;
  start: number;
  end: number;
  scene: string;
};
/** Sentence-level VO timestamps, snapped to the measured pauses. */
export const VO_SENTENCES: VoSentence[] = ${JSON.stringify(
  sentences.map((sentence, index) => ({
    id: `V${String(index + 1).padStart(2, '0')}`,
    text: sentence.text,
    start: round2(sentence.start / 1000),
    end: round2(sentence.end / 1000),
    scene: `S${SCENE_GROUPS.findIndex((group) => group.includes(index))}`,
  })),
  null,
  2,
)};

export type SceneTiming = {
  id: string;
  /** Scene start, ~0.2s before its first sentence. */
  from: number;
  /** Scene end, inside the pause after its last sentence. */
  to: number;
  speechStart: number;
  speechEnd: number;
  sentenceIds: string[];
};
export const SCENES: SceneTiming[] = ${JSON.stringify(
  sceneRows.map((row, index) => ({
    ...row,
    sentenceIds:
      index === SCENE_GROUPS.length
        ? []
        : SCENE_GROUPS[index].map((sentenceIndex) => `V${String(sentenceIndex + 1).padStart(2, '0')}`),
  })),
  null,
  2,
)};

/** Continuous VO activity windows used for music ducking. */
export const SPEECH_WINDOWS: Array<{startMs: number; endMs: number}> = ${JSON.stringify(
  speechWindows.map((w) => ({startMs: ts(w.start), endMs: ts(w.end)})),
  null,
  2,
)};

export const secondsToFrames = (seconds: number) => Math.round(seconds * FPS);
export const framesToSeconds = (frames: number) => frames / FPS;
`;

fs.writeFileSync(path.join(root, 'src', 'scenes.ts'), generated);
const captionJson = JSON.stringify(captions, null, 2) + '\n';
fs.writeFileSync(path.join(root, 'src', 'captions.json'), captionJson);
fs.writeFileSync(path.join(root, 'public', 'captions.json'), captionJson);

console.log(`VO ends at ${voEnd}s; composition ${durationSeconds}s (${Math.round(durationSeconds * 30)} frames)`);
console.log(`Wrote ${sentences.length} sentences, ${captions.length} captions, ${sceneRows.length} scenes`);
for (const row of sceneRows) {
  console.log(
    `  ${row.id}: ${row.from.toFixed(2)}-${row.to.toFixed(2)}s  speech ${row.speechStart.toFixed(2)}-${row.speechEnd.toFixed(2)}s`,
  );
}
