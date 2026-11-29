import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS} from '../theme';

const InviteCard: React.FC<{label: string; delay: number; glyph: string}> = ({label, delay, glyph}) => (
  <Reveal delay={delay} y={24} style={{flex: 1}}>
    <GlassCard style={{minHeight: 210, display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
      <div
        style={{
          width: 62,
          height: 62,
          borderRadius: 18,
          background: 'rgba(16,185,129,0.14)',
          border: `1px solid rgba(16,185,129,0.42)`,
          color: COLORS.emerald,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 40,
          fontFamily: FONTS.inter,
        }}
      >
        {glyph}
      </div>
      <div style={{fontFamily: FONTS.inter, fontSize: 40, fontWeight: 700, color: COLORS.white}}>{label}</div>
    </GlassCard>
  </Reveal>
);

export const S7: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const linkOpacity = interpolate(frame, [110, 140], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={198} glow="green" sunOpacity={0.22}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: box.right, paddingTop: box.top}}>
        <Reveal delay={2} y={24}>
          <Eyebrow>Open source</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={28}>
          <Headline size={74} style={{marginTop: 18}}>Build with us.</Headline>
        </Reveal>
        <Reveal delay={28} y={18} style={{marginTop: 22}}>
          <div
            style={{
              display: 'inline-block',
              padding: '12px 24px',
              borderRadius: 999,
              border: `1px solid rgba(245,196,81,0.4)`,
              color: COLORS.gold,
              fontFamily: FONTS.inter,
              fontSize: 36,
            }}
          >
            MIT code · CC BY 4.0 data
          </div>
        </Reveal>
        <div style={{display: 'flex', gap: 18, marginTop: box.portrait ? 56 : 34}}>
          <InviteCard label="Add a model" glyph="+" delay={52} />
          <InviteCard label="Add tasks" glyph="≡" delay={68} />
          <InviteCard label="Add a domain" glyph="◇" delay={84} />
        </div>
        <Reveal delay={124} y={20} style={{marginTop: box.portrait ? 52 : 30}}>
          <Body size={42} color={COLORS.white}>
            Leaderboard is open — be the first verified result.
          </Body>
        </Reveal>
        <div style={{opacity: linkOpacity, marginTop: 16}}>
          <Body size={38} color={COLORS.emerald}>Link in the comments. ↓</Body>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
