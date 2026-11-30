import {SCENES, secondsToFrames} from './scenes';

/** Single source of truth for scene lengths: the VO-derived timing data. */
export const getSceneTiming = (id: string) => {
  const scene = SCENES.find((item) => item.id === id);
  if (!scene) throw new Error(`Unknown scene ${id}`);
  const from = secondsToFrames(scene.from);
  return {
    from,
    to: secondsToFrames(scene.to),
    durationInFrames: secondsToFrames(scene.to) - from,
    speechStart: scene.speechStart,
    speechEnd: scene.speechEnd,
  };
};

export const getSceneDuration = (id: string) => getSceneTiming(id).durationInFrames;
