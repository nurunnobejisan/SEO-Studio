import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS} from '../theme';

const Counter: React.FC<{
  value: number;
  suffix?: string;
  label: string;
  delay: number;
  decimals?: number;
}> = ({value, suffix = '', label, delay, decimals = 0}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - delay,
    fps,
    config: {damping: 200, mass: 0.9, stiffness: 120},
    durationInFrames: 60,
  });
  const current = value * progress;
  return (
    <GlassCard style={{minHeight: 150, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
      <div style={{fontFamily: FONTS.inter, fontSize: 72, fontWeight: 700, color: COLORS.emerald, lineHeight: 1}}>
        {current.toFixed(decimals)}
        <span style={{fontSize: 44, color: COLORS.gold}}>{suffix}</span>
      </div>
      <div style={{fontFamily: FONTS.inter, fontSize: 34, color: COLORS.text, marginTop: 12}}>{label}</div>
    </GlassCard>
  );
};

const Terminal: React.FC = () => {
  const frame = useCurrentFrame();
  const command = 'uv run banglatau oracle --all';
  const typed = command.slice(0, Math.max(0, Math.min(command.length, Math.floor((frame - 180) / 3))));
  const resultOpacity = interpolate(frame, [250, 270], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <GlassCard style={{padding: '22px 28px', background: 'rgba(3, 8, 14, 0.92)'}}>
      <div style={{display: 'flex', gap: 8, marginBottom: 16}}>
        {[COLORS.sun, COLORS.gold, COLORS.emerald].map((color) => (
          <div key={color} style={{width: 12, height: 12, borderRadius: '50%', background: color, opacity: 0.8}} />
        ))}
      </div>
      <Mono size={36}>
        <span style={{color: COLORS.muted}}>$ </span>
        {typed}
        {frame < 180 + command.length * 3 ? '▍' : ''}
      </Mono>
      <div style={{opacity: resultOpacity, marginTop: 14}}>
        <Mono size={38} color={COLORS.emerald}>✓ 192/192 oracle replay</Mono>
      </div>
    </GlassCard>
  );
};

export const S6: React.FC = () => {
  const box = useContentBox();
  return (
    <SceneShell durationInFrames={315} glow="green" sunOpacity={0.16}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: box.right, paddingTop: box.top}}>
        <Reveal delay={2} y={22}>
          <Eyebrow>Proof of rigor</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={26}>
          <Headline size={64} style={{marginTop: 16}}>
            Verified, not promised.
          </Headline>
        </Reveal>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, marginTop: box.portrait ? 38 : 24}}>
          <Counter value={192} label="scenarios" delay={28} />
          <Counter value={192} suffix="/192" label="oracle replay" delay={44} />
          <Counter value={286} label="tests passing" delay={60} />
          <Counter value={92.85} suffix="%" label="coverage" delay={76} decimals={2} />
        </div>
        <Reveal delay={110} y={14} style={{marginTop: 16}}>
          <Body size={34} color={COLORS.muted}>
            4 domains × 4 conditions · paired bootstrap 95% CIs · language-fidelity metrics
          </Body>
        </Reveal>
        <Reveal delay={174} y={20} style={{marginTop: box.portrait ? 30 : 18}}>
          <Terminal />
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
