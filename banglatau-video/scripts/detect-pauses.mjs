// Detect the natural pauses in the voiceover with ffmpeg silencedetect.
// Run this after replacing public/voice-clean.m4a, then `npm run build:data`.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root = process.cwd();
const ffmpeg = path.join(root, 'node_modules', 'ffmpeg-static', 'ffmpeg');
const voice = path.join(root, 'public', 'voice-clean.m4a');
const output = path.join(root, 'scripts', 'vo-pauses.json');

const result = spawnSync(
  ffmpeg,
  ['-hide_banner', '-nostats', '-i', voice, '-af', 'silencedetect=noise=-38dB:d=0.12', '-f', 'null', '-'],
  {encoding: 'utf8'},
);
const stderr = result.stderr ?? '';

const pauses = [];
let start = null;
for (const line of stderr.split('\n')) {
  const s = line.match(/silence_start:\s*([\d.]+)/);
  if (s) {
    start = Number(s[1]);
    continue;
  }
  const e = line.match(/silence_end:\s*([\d.]+)/);
  if (e && start !== null) {
    const end = Number(e[1]);
    // Keep only pauses that are long enough to be a sentence/scene boundary.
    if (end - start >= 0.12) pauses.push({start, end, duration: end - start});
    start = null;
  }
}

fs.writeFileSync(output, JSON.stringify(pauses, null, 2) + '\n');
console.log(`Detected ${pauses.length} voiceover pauses -> ${path.relative(root, output)}`);
