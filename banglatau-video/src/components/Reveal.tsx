import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';

type Props = {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  y?: number;
  style?: React.CSSProperties;
  /** Label used by the dev-only layout audit. */
  audit?: string;
};

/**
 * Lightweight entrance: opacity + a 12px lift over 10-12 frames.
 * The old 14px blur made headings unreadable for too long; the blur is now
 * capped at 3px and cleared well inside 0.3s at 30fps.
 */
export const Reveal: React.FC<Props> = ({
  children,
  delay = 0,
  duration = 11,
  y = 12,
  style,
  audit,
}) => {
  const frame = useCurrentFrame();
  const animFrames = Math.min(12, Math.max(10, duration));
  const progress = interpolate(frame, [delay, delay + animFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = interpolate(progress, [0, 0.75], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const translate = interpolate(progress, [0, 1], [y, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const blur = interpolate(progress, [0, 0.6], [3, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      data-audit={audit}
      style={{
        opacity,
        transform: `translateY(${translate}px)`,
        filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
