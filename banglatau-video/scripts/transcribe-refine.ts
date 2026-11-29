import fs from 'node:fs';
import path from 'node:path';
import {toCaptions, transcribe} from '@remotion/install-whisper-cpp';

const whisperPath = path.join(process.cwd(), 'whisper.cpp');
const whisperCppVersion = '1.5.5';
const model = 'large-v3';
const inputPath = path.join(process.cwd(), 'public', 'voice-16k.wav');

const PROMPT =
  'BanglaTau is an open source benchmark for Bangla and Banglish customer service agents. ' +
  'Terms: BanglaTau, Banglish, tau-bench, tau squared bench, GitHub, Shapla Pay, KenaBazaar, ' +
  'Kodom Bank PLC, Megh Telecom, oracle replay, database state, scenarios, localized, ' +
  'mobile wallet, Facebook page shop, telecom, leaderboard, verified, MIT license, CC BY 4.0.';

type Token = {text: string; t_dtw: number; p: number};

const main = async () => {
  console.log('Re-transcribing large-v3 with vocabulary hints...');
  const whisperCppOutput = await transcribe({
    inputPath,
    whisperPath,
    whisperCppVersion,
    model,
    tokenLevelTimestamps: true,
    language: null,
    printOutput: false,
    additionalArgs: ['--prompt', PROMPT, '--max-len', '80'],
  });

  fs.writeFileSync(
    path.join(process.cwd(), 'scripts', 'whisper-raw.json'),
    JSON.stringify(whisperCppOutput, null, 2),
  );

  const {captions} = toCaptions({whisperCppOutput});
  const detectedLanguage = whisperCppOutput.result.language;

  // Group the token-level segments into readable caption lines, splitting on
  // natural pauses. Word tokens keep their own DTW timestamps for highlighting.
  type Group = {text: string; startMs: number; endMs: number; words: {text: string; startMs: number; endMs: number}[]};
  const groups: Group[] = [];
  const GAP_MS = 340;
  const MAX_CHARS = 96;

  whisperCppOutput.transcription.forEach((item, index) => {
    const caption = captions[index];
    if (!caption || !item.text.trim()) return;
    const tokens = item.tokens.filter(
      (token) => token.text.trim() && token.text.trim() !== '[_BEG_]',
    ) as Token[];
    const last = groups[groups.length - 1];
    const canJoin =
      last &&
      item.offsets.from - last.endMs < GAP_MS &&
      last.text.length + caption.text.length + 1 <= MAX_CHARS;

    if (canJoin) {
      last.text = `${last.text} ${caption.text}`.replace(/\s+/g, ' ').trim();
      last.endMs = item.offsets.to;
      for (const token of tokens) {
        last.words.push({text: token.text.trim(), startMs: Math.max(0, token.t_dtw * 10), endMs: item.offsets.to});
      }
    } else {
      groups.push({
        text: caption.text.replace(/\s+/g, ' ').trim(),
        startMs: item.offsets.from,
        endMs: item.offsets.to,
        words: tokens.map((token) => ({
          text: token.text.trim(),
          startMs: Math.max(0, token.t_dtw * 10),
          endMs: item.offsets.to,
        })),
      });
    }
  });

  // Give each word a sensible end time: the next word's start, capped at the
  // caption boundary, so the gold highlight tracks actual speech.
  for (const group of groups) {
    group.words = group.words.map((word, index) => {
      const next = group.words[index + 1];
      const computedEnd = next ? Math.max(word.startMs + 1, next.startMs) : group.endMs;
      return {...word, endMs: Math.min(Math.max(computedEnd, word.startMs + 1), group.endMs + 100)};
    });
  }

  const corrections: Array<[RegExp, string]> = [
    [/\bBangla[\s-]?[Tt]au\b/g, 'BanglaTau'],
    [/\bBang\s*la\s*Ch[a]?ho\b/gi, 'BanglaTau'],
    [/\bBanglish\b/gi, 'Banglish'],
    [/\bBang\s*lish\b/gi, 'Banglish'],
    [/\btau[\s-]*bench\b/gi, 'τ-bench'],
    [/\bGit\s*hub\b/gi, 'GitHub'],
  ];
  const correct = (text: string) =>
    corrections.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), text);

  const finalCaptions = groups.map((group) => ({
    text: correct(group.text),
    startMs: group.startMs,
    endMs: group.endMs,
    words: group.words.map((word) => ({...word, text: correct(word.text)})),
  }));

  fs.writeFileSync(
    path.join(process.cwd(), 'public', 'captions.json'),
    JSON.stringify(finalCaptions, null, 2),
  );
  const transcript = finalCaptions
    .map((caption) => `[${(caption.startMs / 1000).toFixed(2)}–${(caption.endMs / 1000).toFixed(2)}] ${caption.text}`)
    .join('\n');
  fs.writeFileSync(
    path.join(process.cwd(), 'scripts', 'transcript.txt'),
    `Language: ${detectedLanguage}\nModel: ${model}\n\n${transcript}\n`,
  );

  console.log(`Language: ${detectedLanguage}, captions: ${finalCaptions.length}`);
  console.log('\n--- FULL TRANSCRIPT ---\n');
  console.log(transcript);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
