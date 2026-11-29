import {useVideoConfig} from 'remotion';
import {SAFE} from './theme';

export const useContentBox = () => {
  const {width, height} = useVideoConfig();
  const portrait = height > 1200;
  const top = portrait ? 168 : 132;
  const bottomInset = portrait ? 318 : 250;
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
