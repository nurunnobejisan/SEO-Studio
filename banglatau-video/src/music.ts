import {interpolate} from 'remotion';
import {DURATION_FRAMES, FPS, SCENES, SPEECH_WINDOWS, secondsToFrames} from './scenes';

const DUCK_DB = -9;
const DUCK = Math.pow(10, DUCK_DB / 20); // ~0.355
const ATTACK_FRAMES = 4;
const RELEASE_FRAMES = 10;
const PROOF_SCENE = SCENES.find((scene) => scene.id === 'S6');
const PROOF_START = PROOF_SCENE ? secondsToFrames(PROOF_SCENE.from) : Infinity;
const PROOF_END = PROOF_SCENE ? secondsToFrames(PROOF_SCENE.to) : -Infinity;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const isSpeaking = (frame: number) => {
  const ms = (frame / FPS) * 1000;
  return SPEECH_WINDOWS.some(({startMs, endMs}) => ms >= startMs && ms < endMs);
};

/**
 * Music bed ducked with the same VO timestamps used for the scenes.
 * 4-frame attack, 10-frame release, 1s fade in, small lift on the proof
 * scene, and a 2s resolve over the end card.
 */
export const getMusicVolume = (frame: number) => {
  const speaking = isSpeaking(frame);
  let gate: number;

  if (speaking) {
    let start = frame;
    while (start > 0 && isSpeaking(start - 1)) start--;
    gate =
      frame - start < ATTACK_FRAMES
        ? interpolate(frame, [start, start + ATTACK_FRAMES], [1, DUCK], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          })
        : DUCK;
  } else {
    let end = frame;
    while (end > 0 && !isSpeaking(end - 1)) end--;
    gate =
      frame - end < RELEASE_FRAMES
        ? interpolate(frame, [end, end + RELEASE_FRAMES], [DUCK, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          })
        : 1;
  }

  const lift = frame >= PROOF_START && frame <= PROOF_END ? 1.12 : 1;
  const fadeIn = interpolate(frame, [0, FPS], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [DURATION_FRAMES - 2 * FPS, DURATION_FRAMES], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return clamp(gate * lift * fadeIn * fadeOut);
};
