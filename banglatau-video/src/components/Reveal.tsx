import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';

type Props = {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  y?: number;
  style?: React.CSSProperties;
};

export const Reveal: React.FC<Props> = ({
  children,
  delay = 0,
  duration = 24,
  y = 28,
  style,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - delay,
    fps,
    config: {damping: 200, mass: 0.75, stiffness: 165},
    durationInFrames: duration,
  });
  const opacity = interpolate(progress, [0, 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const translate = interpolate(progress, [0, 1], [y, 0]);
  const blur = interpolate(progress, [0, 1], [14, 0]);

  return (
    <div
      style={{
        opacity,
        transform: `translateY(${translate}px)`,
        filter: blur > 0.1 ? `blur(${blur}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
