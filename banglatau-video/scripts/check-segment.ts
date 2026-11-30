import path from 'node:path';
import {transcribe} from '@remotion/install-whisper-cpp';

const main = async () => {
  const output = await transcribe({
    inputPath: path.join(process.cwd(), 'public', 'segment-check.wav'),
    whisperPath: path.join(process.cwd(), 'whisper.cpp'),
    whisperCppVersion: '1.5.5',
    model: 'large-v3',
    tokenLevelTimestamps: false,
    language: 'en',
    printOutput: false,
  });
  console.log(output.transcription.map((item) => item.text).join('\n'));
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
