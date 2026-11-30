import fs from 'node:fs';
import path from 'node:path';
import type {Caption} from '@remotion/captions';

const captions = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'public', 'captions.json'), 'utf8'),
) as Caption[];

const format = (ms: number) => {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
};

const srt = captions
  .map(
    (caption, index) =>
      `${index + 1}\n${format(caption.startMs)} --> ${format(caption.endMs)}\n${caption.text}\n`,
  )
  .join('\n');

fs.writeFileSync(path.join(process.cwd(), 'out', 'banglatau.srt'), srt);
console.log(`Wrote ${captions.length} cues to out/banglatau.srt`);
