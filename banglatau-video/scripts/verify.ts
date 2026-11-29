/**
 * Post-render verification: stream metadata, EBU R128 loudness, a 2s contact
 * sheet, and a scene/VO agreement check derived from scenes.ts.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import captionsJson from '../src/captions.json';
import {DURATION_SECONDS, SCENES, VO_SENTENCES} from '../src/scenes';

type Caption = {text: string; startMs: number; endMs: number};
type Sentence = {id: string; text: string; start: number; end: number; scene: string};

const root = process.cwd();
const ffmpeg = path.join(root, 'node_modules', 'ffmpeg-static', 'ffmpeg');
const ffprobeDir = path.join(root, 'node_modules', '@remotion', 'compositor-darwin-arm64');
const ffprobe = path.join(ffprobeDir, 'ffprobe');
const video = path.join(root, 'out', 'banglatau-linkedin.mp4');
const checks = path.join(root, 'out', 'checks-final');
fs.mkdirSync(checks, {recursive: true});

const run = (command: string, args: string[]) => {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 100 * 1024 * 1024,
    env: {...process.env, DYLD_LIBRARY_PATH: ffprobeDir},
  });
  if (result.status !== 0 && command === ffmpeg) {
    throw new Error(`${command} failed: ${result.stderr?.slice(-2000)}`);
  }
  return result.stdout ?? '';
};

// ---- Stream metadata -----------------------------------------------------
const probe = JSON.parse(
  run(ffprobe, [
    '-v',
    'error',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    video,
  ]),
);
const videoStream = probe.streams.find((stream: {codec_type: string}) => stream.codec_type === 'video');
const audioStream = probe.streams.find((stream: {codec_type: string}) => stream.codec_type === 'audio');
console.log('--- STREAM CHECK ---');
console.log({
  video: videoStream.codec_name,
  pixelFormat: videoStream.pix_fmt,
  fps: videoStream.avg_frame_rate,
  size: `${videoStream.width}x${videoStream.height}`,
  duration: Number(videoStream.duration).toFixed(2),
  audio: audioStream.codec_name,
  sampleRate: audioStream.sample_rate,
  channels: audioStream.channels,
  audioBitrate: Number(audioStream.bit_rate),
});

// ---- Integrated loudness and true peak ----------------------------------
const loudnessStderr = spawnSync(
  ffmpeg,
  ['-hide_banner', '-nostats', '-i', video, '-filter_complex', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'],
  {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024},
).stderr ?? '';
// ebur128 prints an initial -70 LUFS summary before the final one.
const loudnessReports = [
  ...loudnessStderr.matchAll(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/g),
];
const integrated = loudnessReports[loudnessReports.length - 1];
const truePeak = loudnessStderr.match(/Peak:\s*(-?[\d.]+) dBFS/);
console.log('--- EBU R128 ---');
console.log({
  integratedLufs: integrated ? Number(integrated[1]) : null,
  truePeakDbTp: truePeak ? Number(truePeak[1]) : null,
  target: '-14 LUFS / <= -1 dBTP',
});

// ---- Contact sheet: one frame every 2s ----------------------------------
const framesDir = path.join(checks, 'frames');
fs.mkdirSync(framesDir, {recursive: true});
run(ffmpeg, [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-i',
  video,
  '-vf',
  'fps=1/2,scale=324:405',
  path.join(framesDir, 'f_%03d.png'),
]);
run(ffmpeg, [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-pattern_type',
  'glob',
  '-i',
  path.join(framesDir, 'f_*.png'),
  '-vf',
  'tile=6x8',
  '-frames:v',
  '1',
  path.join(checks, 'contact-sheet.png'),
]);
console.log(`--- CONTACT SHEET ---\n${path.relative(root, path.join(checks, 'contact-sheet.png'))}`);

// ---- Scene / VO agreement ------------------------------------------------
const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
const sentences = VO_SENTENCES as Sentence[];
const captions = captionsJson as Caption[];
const captionToSentence = (caption: Caption) => {
  const key = normalize(caption.text);
  return sentences.find((sentence) => normalize(sentence.text).startsWith(key)) ?? null;
};

const disagreements: string[] = [];
const sceneAt = (time: number) => SCENES.find((scene) => time >= scene.from && time < scene.to);
for (const scene of SCENES) {
  const own = sentences.filter((sentence) => sentence.scene === scene.id);
  if (!own.length) continue; // end card
  const first = own[0];
  const last = own[own.length - 1];
  const lead = first.start - scene.from;
  const tail = last.end - scene.to;
  // A scene may linger in a measured pause; it only disagrees if it cuts off
  // audio that is still being spoken.
  if (lead > 0.3) {
    disagreements.push(`${scene.id}: starts ${lead.toFixed(2)}s after first sentence (>0.3s)`);
  }
  if (tail > 0.3) {
    disagreements.push(`${scene.id}: ends ${tail.toFixed(2)}s before last sentence (>0.3s)`);
  }
}

const captionMismatches: string[] = [];
for (let time = 0; time < Math.min(DURATION_SECONDS, 86); time += 2) {
  const scene = sceneAt(time);
  const caption = captions.find((cue) => time >= cue.startMs / 1000 && time <= cue.endMs / 1000);
  if (!scene || !caption) continue;
  const sentence = captionToSentence(caption);
  if (sentence && sentence.scene !== scene.id) {
    // Captions may trail into the first 0.3s of the next scene.
    const overlap = time - scene.to;
    if (overlap < -0.3) {
      captionMismatches.push(`${time.toFixed(0)}s: scene ${scene.id} shows caption "${caption.text.slice(0, 34)}"`);
    }
  }
}
console.log('--- SCENE / VO AGREEMENT ---');
console.log(disagreements.length ? disagreements.join('\n') : 'all scenes within 0.3s');
console.log('--- CAPTION / SCENE MISMATCHES (>0.3s) ---');
console.log(captionMismatches.length ? captionMismatches.join('\n') : 'none');
