import {interpolate} from 'remotion';
import {DURATION_FRAMES, FPS, SPEECH_WINDOWS} from './timing';

// Optional music: only used when public/music.mp3 exists and HAS_MUSIC is true.
export const getMusicVolume = (frame: number) => {
  const ms = (frame / FPS) * 1000;
  const speaking = SPEECH_WINDOWS.some(({startMs, endMs}) => ms >= startMs && ms <= endMs);
  const base = speaking ? 0.05 : 0.12;
  const fadeIn = interpolate(frame, [0, FPS], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [DURATION_FRAMES - 2 * FPS, DURATION_FRAMES], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return base * fadeIn * fadeOut;
};
