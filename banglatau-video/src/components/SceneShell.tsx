import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {useGlobalFrame} from '../GlobalFrame';
import {COLORS, GRADIENT} from '../theme';
import {DURATION_FRAMES} from '../scenes';

const GRAIN_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.5'/%3E%3C/svg%3E")`;

export const useSceneFade = (durationInFrames: number, fadeIn = 12, fadeOut = 14) => {
  const frame = useCurrentFrame();
  return (
    interpolate(frame, [0, fadeIn], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }) *
    interpolate(frame, [durationInFrames - fadeOut, durationInFrames], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  );
};

export const Sun: React.FC<{
  progress: number;
  size?: number;
  opacity?: number;
  style?: React.CSSProperties;
}> = ({progress, size = 560, opacity = 0.85, style}) => {
  const {height} = useVideoConfig();
  // Off-centre, well away from the left-aligned text columns.
  const top = interpolate(progress, [0, 1], [height * 0.92, height * 0.16]);
  return (
    <div
      style={{
        position: 'absolute',
        width: size,
        height: size,
        top,
        left: '78%',
        marginLeft: -size / 2,
        borderRadius: '50%',
        background: `radial-gradient(circle at 50% 50%, rgba(244,42,65,0.96) 0%, rgba(244,42,65,0.72) 48%, rgba(244,42,65,0.12) 76%, rgba(244,42,65,0) 100%)`,
        boxShadow: `0 0 140px 30px rgba(244,42,65,0.22)`,
        opacity,
        ...style,
      }}
    />
  );
};

type Props = {
  children: React.ReactNode;
  durationInFrames: number;
  glow?: 'green' | 'sun' | 'brand' | 'none';
  sunOpacity?: number;
  sunSize?: number;
};

export const SceneShell: React.FC<Props> = ({
  children,
  durationInFrames,
  glow = 'green',
  sunOpacity = 0.32,
  sunSize,
}) => {
  const localFrame = useCurrentFrame();
  const globalFrame = useGlobalFrame();
  const {width, height} = useVideoConfig();
  const fade = useSceneFade(durationInFrames);
  const drift = interpolate(localFrame, [0, durationInFrames], [1, 1.02]);
  const grainOffset = (globalFrame * 0.35) % 180;

  const glowColor =
    glow === 'sun'
      ? 'rgba(244,42,65,0.06)'
      : glow === 'none'
        ? 'rgba(16,185,129,0.06)'
        : glow === 'brand'
          ? 'rgba(16,185,129,0.12)'
          : 'rgba(16,185,129,0.16)';

  return (
    <AbsoluteFill style={{opacity: fade, backgroundColor: COLORS.night}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 42%, ${glowColor} 0%, rgba(7,11,20,0) 62%), radial-gradient(circle at 8% 88%, rgba(0,106,78,0.14) 0%, rgba(7,11,20,0) 48%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: GRAIN_SVG,
          backgroundRepeat: 'repeat',
          opacity: 0.045,
          transform: `translate(${grainOffset}px, ${-grainOffset}px)`,
        }}
      />
      {glow === 'sun' ? (
        <Sun
          progress={globalFrame / DURATION_FRAMES}
          size={sunSize ?? Math.min(width, height) * 0.52}
          // Keep the red glow at ~25% opacity maximum.
          opacity={Math.min(0.25, sunOpacity * 0.4)}
        />
      ) : null}
      <AbsoluteFill style={{transform: `scale(${drift})`}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

export const GlassCard: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
  accent?: boolean;
}> = ({children, style, accent = false}) => (
  <div
    style={{
      background: COLORS.glass,
      border: `1px solid ${accent ? 'rgba(16,185,129,0.5)' : COLORS.line}`,
      borderRadius: 28,
      padding: 28,
      boxShadow: accent
        ? '0 24px 80px rgba(16,185,129,0.16)'
        : '0 24px 70px rgba(0,0,0,0.32)',
      ...style,
    }}
  >
    {children}
  </div>
);

export const GradientPill: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({children, style}) => (
  <div
    style={{
      background: GRADIENT,
      borderRadius: 999,
      padding: '12px 26px',
      color: COLORS.night,
      fontWeight: 700,
      fontSize: 34,
      ...style,
    }}
  >
    {children}
  </div>
);
