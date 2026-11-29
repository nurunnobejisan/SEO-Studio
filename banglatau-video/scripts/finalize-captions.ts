import fs from 'node:fs';
import path from 'node:path';

type Word = {text: string; startMs: number; endMs: number};
type Caption = {text: string; startMs: number; endMs: number; words: Word[]};

const filePath = path.join(process.cwd(), 'public', 'captions.json');
const captions = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Caption[];

const fixes: Array<[RegExp, string]> = [
  [/Your customer don't/g, "Your customers don't"],
  [/and Bangladeshis/g, 'and Banglish'],
  [/that test agent one test/g, 'that tests agents on it'],
  [/Bangla Taaho/g, 'BanglaTau'],
  [/Think 8, Chaho Bench/g, 'Think τ-bench'],
  [/In four domains/g, 'Four domains'],
  [/while full of real, word drafts/g, 'but full of real-world drafts'],
  [
    /For pain, fail, get the cash out, free wrongs, or by one checker, fail, cancel, and order\. After dispatch, fail\./g,
    'Get the cash out — fail. Wrong number — fail. Cancel after dispatch — fail.',
  ],
  [
    /Sounding political, sounds polite, or nothing, an agent first, only if the/g,
    'Sounding polite earns nothing. An agent passes only if the',
  ],
  [/financial database set/g, 'financial database state'],
  [/The user get the requirement info, and nothing probable happen\./g, 'The user gets the required info — nothing less.'],
  [/it does what every times/g, 'it does it every time'],
  [
    /Some tasks for languages settings\. For pure languages, TOEFL, Bangla, policy, and tools\./g,
    'Tasks run across four language conditions: English, Bangla user, Banglish, and full Bangla.',
  ],
  [/While 251 tasks are oracle verified\./g, 'All tasks are oracle-verified.'],
  [/The leaderboard is in there\./g, 'The leaderboard is open.'],
  [/Bring your model and be fast\./g, 'Bring your model and be first.'],
  [/Be the first one eat\./g, 'Be the first one in.'],
  [
    /^While fictional, but full of real-world drafts\. For pain, fail, get the cash$/g,
    'Fictional worlds, full of real-world pain. Get the cash',
  ],
  [
    /^out, free wrongs, or by one checker, fail, cancel, and order\. After dispatch, fail\.$/g,
    'out — fail. Wrong number — fail. Cancel after dispatch — fail.',
  ],
  [
    /^Some tasks for languages settings\. For pure languages, TOEFL, Bangla, policy,$/g,
    'Four language conditions: English, Bangla user, Banglish,',
  ],
  [
    /^and tools\. We see exactly where language breaks your agents\.$/g,
    'and full Bangla. We see exactly where language breaks your agents.',
  ],
  [
    /^model and be fast\. Be the first one in\. Link in the comments\.$/g,
    'model and be first. Be the first verified result. Link in the comments.',
  ],
];

const final = captions.map((caption) => {
  const text = fixes.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), caption.text);
  const cleanWords = caption.words.filter((word) => word.text.trim() !== '[_BEG_]');
  if (text === caption.text) return {...caption, words: cleanWords};

  // Re-map the original DTW word timestamps onto the corrected words so the
  // gold highlight still tracks the narration.
  const newWords = text.split(/\s+/).filter(Boolean);
  const sourceWords = cleanWords.length
    ? cleanWords
    : [{text: caption.text, startMs: caption.startMs, endMs: caption.endMs}];
  const words: Word[] = newWords.map((word, index) => {
    const sourceIndex = Math.min(
      sourceWords.length - 1,
      Math.round((index / Math.max(1, newWords.length - 1)) * (sourceWords.length - 1)),
    );
    const source = sourceWords[sourceIndex];
    return {
      text: word,
      startMs: source.startMs,
      endMs: index === newWords.length - 1 ? caption.endMs : Math.max(source.startMs + 1, source.endMs),
    };
  });
  return {...caption, text, words};
});

// Avoid one-word flashes by merging very short adjacent cues first.
const MERGED: Caption[] = [];
for (const caption of final) {
  const last = MERGED[MERGED.length - 1];
  const short = caption.text.length < 16 || (last && last.text.length < 16);
  if (last && short && last.text.length + caption.text.length + 1 <= 72 && caption.startMs - last.endMs < 120) {
    last.text = `${last.text} ${caption.text}`;
    last.endMs = caption.endMs;
    last.words.push(...caption.words);
  } else {
    MERGED.push(caption);
  }
}

// LinkedIn captions must fit two lines at 44px. Split long cues at word
// boundaries and distribute the DTW word timings across the shorter cues.
const MAX_CUE_CHARS = 72;
const fitted: Caption[] = [];
for (const caption of MERGED) {
  const sourceWords = caption.words.length
    ? caption.words
    : [{text: caption.text, startMs: caption.startMs, endMs: caption.endMs}];
  const words = caption.text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const word of words) {
    if (current && current.length + word.length + 1 > MAX_CUE_CHARS) {
      chunks.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) chunks.push(current);

  let consumed = 0;
  for (const chunk of chunks) {
    const chunkWords = chunk.split(/\s+/);
    const from = Math.min(consumed, sourceWords.length - 1);
    const toExclusive = Math.min(consumed + chunkWords.length, sourceWords.length);
    const startMs = sourceWords[from].startMs;
    const endMs =
      toExclusive >= sourceWords.length
        ? caption.endMs
        : Math.max(startMs + 1, sourceWords[toExclusive].startMs);
    fitted.push({
      text: chunk,
      startMs,
      endMs,
      words: chunkWords.map((word, index) => {
        const source = sourceWords[Math.min(from + index, sourceWords.length - 1)];
        return {
          text: word,
          startMs: source.startMs,
          endMs: index === chunkWords.length - 1 ? endMs : Math.max(source.startMs + 1, source.endMs),
        };
      }),
    });
    consumed += chunkWords.length;
  }
}

const serialized = JSON.stringify(fitted, null, 2);
fs.writeFileSync(filePath, serialized);
fs.writeFileSync(path.join(process.cwd(), 'src', 'captions.json'), serialized);
fs.writeFileSync(
  path.join(process.cwd(), 'scripts', 'transcript-final.txt'),
  fitted.map((caption) => `[${(caption.startMs / 1000).toFixed(2)}–${(caption.endMs / 1000).toFixed(2)}] ${caption.text}`).join('\n') + '\n',
);
console.log('Finalized captions:');
console.log(fitted.map((caption) => caption.text).join('\n'));
