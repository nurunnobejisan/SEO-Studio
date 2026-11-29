import fs from 'node:fs';
import path from 'node:path';
import {
  downloadWhisperModel,
  installWhisperCpp,
  toCaptions,
  transcribe,
  type WhisperModel,
} from '@remotion/install-whisper-cpp';

const whisperPath = path.join(process.cwd(), 'whisper.cpp');
const whisperCppVersion = '1.5.5';
const inputPath = path.join(process.cwd(), 'public', 'voice-16k.wav');
const outputPath = path.join(process.cwd(), 'public', 'captions.json');
const transcriptPath = path.join(process.cwd(), 'scripts', 'transcript.txt');

const main = async () => {
  console.log('[1/4] Installing whisper.cpp', whisperCppVersion);
  await installWhisperCpp({to: whisperPath, version: whisperCppVersion});

  let model: WhisperModel = 'large-v3';
  console.log('[2/4] Downloading model', model);
  try {
    await downloadWhisperModel({model, folder: whisperPath});
  } catch (error) {
    console.error('large-v3 download failed, falling back to medium:', error);
    model = 'medium';
    await downloadWhisperModel({model, folder: whisperPath});
  }

  console.log('[3/4] Transcribing with token-level timestamps');
  let whisperCppOutput;
  try {
    whisperCppOutput = await transcribe({
      inputPath,
      whisperPath,
      whisperCppVersion,
      model,
      tokenLevelTimestamps: true,
      language: null,
      printOutput: false,
      onProgress: (progress) => {
        if (Math.round(progress * 100) % 10 === 0) {
          console.log(`  progress: ${Math.round(progress * 100)}%`);
        }
      },
    });
  } catch (error) {
    if (model !== 'large-v3') throw error;
    console.error('large-v3 transcription failed, falling back to medium:', error);
    model = 'medium';
    await downloadWhisperModel({model, folder: whisperPath});
    whisperCppOutput = await transcribe({
      inputPath,
      whisperPath,
      whisperCppVersion,
      model,
      tokenLevelTimestamps: true,
      language: null,
      printOutput: false,
    });
  }

  const {captions} = toCaptions({whisperCppOutput});
  const detectedLanguage = whisperCppOutput.result.language;

  // Keep the toCaptions() output, enriched with word-level tokens for the
  // word-by-word highlight used by src/Captions.tsx.
  const enriched = captions.map((caption, index) => {
    const item = whisperCppOutput.transcription[index];
    const tokens = (item?.tokens ?? []).filter((token) => token.text.trim() !== '');
    const words = tokens.map((token, tokenIndex) => {
      const startMs = Math.max(0, token.t_dtw * 10);
      const next = tokens[tokenIndex + 1];
      const endMs = next
        ? Math.max(startMs + 1, next.t_dtw * 10)
        : Math.max(startMs + 1, caption.endMs);
      return {
        text: token.text.trim(),
        startMs,
        endMs: Math.min(endMs, caption.endMs + 120),
      };
    });
    return {
      ...caption,
      text: caption.text.replace(/\s+/g, ' ').trim(),
      words,
    };
  });

  const corrections: Array<[RegExp, string]> = [
    [/\bBangla[\s-]?\s?tau\b/gi, 'BanglaTau'],
    [/\bBanglish\b/gi, 'Banglish'],
    [/\btao\b/gi, 'Tau'],
    [/\bGitHub\b/gi, 'GitHub'],
    [/\bgithub\b/gi, 'GitHub'],
    [/\bTAU\b/g, 'Tau'],
  ];
  const correct = (text: string) =>
    corrections.reduce((acc, [from, to]) => acc.replace(from, to), text);

  const finalCaptions = enriched.map((caption) => ({
    ...caption,
    text: correct(caption.text),
    words: caption.words.map((word) => ({...word, text: correct(word.text)})),
  }));

  fs.writeFileSync(outputPath, JSON.stringify(finalCaptions, null, 2));
  const plain = finalCaptions
    .map(
      (caption) =>
        `[${(caption.startMs / 1000).toFixed(2)}–${(caption.endMs / 1000).toFixed(2)}] ${caption.text}`,
    )
    .join('\n');
  fs.writeFileSync(
    transcriptPath,
    `Language: ${detectedLanguage}\nModel: ${model}\n\n${plain}\n`,
  );

  console.log(`[4/4] Done. Language: ${detectedLanguage}. Model: ${model}`);
  console.log(`Captions: ${finalCaptions.length}`);
  console.log('\n--- FULL TRANSCRIPT ---\n');
  console.log(plain);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
