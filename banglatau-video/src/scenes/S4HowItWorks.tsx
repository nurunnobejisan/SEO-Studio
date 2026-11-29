import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS, GRADIENT} from '../theme';

const Node: React.FC<{title: string; sub: string; delay: number; accent?: boolean}> = ({
  title,
  sub,
  delay,
  accent = false,
}) => (
  <Reveal delay={delay} y={22} style={{flex: 1}}>
    <div
      style={{
        height: 158,
        borderRadius: 24,
        background: accent ? GRADIENT : 'rgba(12,20,34,0.86)',
        border: `1px solid ${accent ? 'rgba(16,185,129,0.6)' : COLORS.line}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        boxShadow: '0 20px 60px rgba(0,0,0,0.28)',
      }}
    >
      <div style={{fontFamily: FONTS.inter, fontSize: 40, fontWeight: 700, color: accent ? COLORS.night : COLORS.white}}>
        {title}
      </div>
      <div style={{fontFamily: FONTS.inter, fontSize: 34, color: accent ? COLORS.night : COLORS.muted, marginTop: 8}}>
        {sub}
      </div>
    </div>
  </Reveal>
);

const Arrow: React.FC<{delay: number}> = ({delay}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [delay, delay + 20], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div style={{width: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: progress}}>
      <div style={{width: 34, height: 2, background: COLORS.emerald, position: 'relative'}}>
        <div
          style={{
            position: 'absolute',
            right: -1,
            top: -6,
            width: 0,
            height: 0,
            borderLeft: '10px solid ' + COLORS.emerald,
            borderTop: '7px solid transparent',
            borderBottom: '7px solid transparent',
          }}
        />
      </div>
    </div>
  );
};

export const S4: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const toolOpacity = interpolate(frame, [80, 104], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const checkScale = interpolate(frame, [116, 140], [0.7, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={201} glow="green" sunOpacity={0.18}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: box.right, paddingTop: box.top}}>
        <Reveal delay={2} y={22}>
          <Eyebrow>How it works</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={26}>
          <Headline size={64} style={{marginTop: 18}}>
            A tool call. A state change. A score.
          </Headline>
        </Reveal>
        <div style={{display: 'flex', alignItems: 'center', marginTop: box.portrait ? 54 : 32}}>
          <Node title="User" sub="Banglish" delay={34} />
          <Arrow delay={52} />
          <Node title="Agent" sub="localized" delay={62} />
          <Arrow delay={80} />
          <Node title="Tool call" sub="executes" delay={90} accent />
          <Arrow delay={108} />
          <Node title="Database" sub="final state" delay={118} />
        </div>
        <div style={{opacity: toolOpacity, marginTop: box.portrait ? 40 : 24}}>
          <GlassCard style={{padding: '22px 28px'}}>
            <Mono size={38}>{'transfer_money(amount=500)  →  ✓ committed'}</Mono>
          </GlassCard>
        </div>
        <div
          style={{
            marginTop: box.portrait ? 34 : 20,
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            transform: `scale(${checkScale})`,
          }}
        >
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: '50%',
              background: 'rgba(16,185,129,0.16)',
              border: `2px solid ${COLORS.emerald}`,
              color: COLORS.emerald,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 36,
              fontFamily: FONTS.inter,
            }}
          >
            ✓
          </div>
          <Body size={40}>Scored on the final database state — not pretty words.</Body>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
