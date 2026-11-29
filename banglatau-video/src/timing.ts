/**
 * @deprecated All VO-derived timing now lives in `scenes.ts`.
 * This shim keeps older imports working; do not add timings here.
 */
export {
  CAPTION_ZONE_HEIGHT,
  CAPTION_ZONE_HEIGHT_SQUARE,
  DURATION_FRAMES,
  DURATION_SECONDS,
  FPS,
  SCENES,
  SPEECH_WINDOWS,
  VO_END,
  VO_PAUSES,
  VO_SENTENCES,
  framesToSeconds,
  secondsToFrames,
} from './scenes';
export type {SceneTiming, VoPause, VoSentence} from './scenes';
