export const FPS = 30;
export const DURATION_FRAMES = 2583;

export type SceneTiming = {
  id: string;
  /** Speech start in seconds. */
  speechStart: number;
  /** Speech end in seconds. */
  speechEnd: number;
  /** Sequence start in seconds (moves into the preceding pause). */
  from: number;
  /** Sequence end in seconds (moves into the following pause). */
  to: number;
};

// Speech windows measured with silencedetect; sequence boundaries sit inside
// the natural pauses so the fades never overlap spoken words.
export const SCENES: SceneTiming[] = [
  {id: 'S0', speechStart: 0, speechEnd: 2.5, from: 0, to: 2.5},
  {id: 'S1', speechStart: 2.5, speechEnd: 26.4, from: 2.5, to: 27.9},
  {id: 'S2', speechStart: 27.9, speechEnd: 38.6, from: 27.9, to: 39.9},
  {id: 'S3', speechStart: 39.9, speechEnd: 48.2, from: 39.9, to: 49.1},
  {id: 'S4', speechStart: 49.1, speechEnd: 55.1, from: 49.1, to: 55.8},
  {id: 'S5', speechStart: 55.8, speechEnd: 65.4, from: 55.8, to: 66.2},
  {id: 'S6', speechStart: 66.2, speechEnd: 76.1, from: 66.2, to: 76.7},
  {id: 'S7', speechStart: 76.7, speechEnd: 82.5, from: 76.7, to: 83.3},
  {id: 'S8', speechStart: 83.3, speechEnd: 86.08, from: 83.3, to: 86.1},
];

export const secondsToFrames = (seconds: number) => Math.round(seconds * FPS);

export const SPEECH_WINDOWS = SCENES.filter((scene) => scene.speechEnd > scene.speechStart).map(
  (scene) => ({
    startMs: scene.speechStart * 1000,
    endMs: scene.speechEnd * 1000,
  }),
);
