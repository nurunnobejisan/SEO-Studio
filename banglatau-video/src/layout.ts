import {useVideoConfig} from 'remotion';
import {CAPTION_ZONE_HEIGHT, CAPTION_ZONE_HEIGHT_SQUARE} from './scenes';
import {SAFE} from './theme';

/**
 * The content box never enters the fixed caption strip at the bottom.
 * All scene layouts are built from this box so a VO/caption change only
 * needs regenerating scenes.ts.
 */
export const useContentBox = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > 1200;
  const top = portrait ? 150 : 120;
  const bottomInset = (portrait ? CAPTION_ZONE_HEIGHT : CAPTION_ZONE_HEIGHT_SQUARE) + 24;
  return {
    left: SAFE,
    right: width - SAFE,
    top,
    bottom: height - bottomInset,
    width: width - SAFE * 2,
    height: height - top - bottomInset,
    portrait,
  };
};
