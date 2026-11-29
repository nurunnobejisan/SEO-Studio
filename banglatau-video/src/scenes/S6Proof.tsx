import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {COLORS, FONTS, SAFE} from '../theme';

const Counter: React.FC<{
  value: number;
  suffix?: string;
  label: string;
  delay: number;
  decimals?: number;
}> = ({value, suffix = '', label, delay, decimals = 0}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // Count-ups complete in the first second, before the VO reaches the claim.
  const progress = spring({
    frame: frame - delay,
    fps,
    config: {damping: 200, mass: 0.9, stiffness: 140},
    durationInFrames: 18,
  });
  const current = value * progress;
  return (
    <div data-audit={`S6 stat ${label}`} style={{minWidth: 0}}>
      <GlassCard style={{minHeight: 140, display: 'flex', flexDirection: 'column', justifyContent: 'center'}}>
        <div style={{fontFamily: FONTS.inter, fontSize: 68, fontWeight: 700, color: COLORS.emerald, lineHeight: 1}}>
          {current.toFixed(decimals)}
          <span style={{fontSize: 42, color: COLORS.gold}}>{suffix}</span>
        </div>
        <div style={{fontFamily: FONTS.inter, fontSize: 32, color: COLORS.text, marginTop: 10}}>{label}</div>
      </GlassCard>
    </div>
  );
};

const Terminal: React.FC = () => {
  const frame = useCurrentFrame();
  const command = 'uv run banglatau oracle --all';
  const typed = command.slice(0, Math.max(0, Math.min(command.length, frame - 42)));
  const resultOpacity = interpolate(frame, [76, 94], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div data-audit="S6 terminal">
      <GlassCard style={{padding: '18px 24px', background: 'rgba(3, 8, 14, 0.92)'}}>
        <div style={{display: 'flex', gap: 8, marginBottom: 12}}>
          {[COLORS.sun, COLORS.gold, COLORS.emerald].map((color) => (
            <div key={color} style={{width: 12, height: 12, borderRadius: '50%', background: color, opacity: 0.8}} />
          ))}
        </div>
        <Mono size={32}>
          <span style={{color: COLORS.muted}}>$ </span>
          {typed}
          {frame < 42 + command.length ? '▍' : ''}
        </Mono>
        <div style={{opacity: resultOpacity, marginTop: 12}}>
          <Mono size={34} color={COLORS.emerald}>✓ 192/192 oracle replay</Mono>
        </div>
      </GlassCard>
    </div>
  );
};

export const S6: React.FC = () => {
  const box = useContentBox();
  return (
    <SceneShell durationInFrames={getSceneDuration('S6')} glow="green" sunOpacity={0.16}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: SAFE, paddingTop: box.top}}>
        <Reveal delay={2} y={22} audit="S6 eyebrow">
          <Eyebrow>Proof of rigor</Eyebrow>
        </Reveal>
        <Reveal delay={8} y={26} audit="S6 headline">
          <Headline size={64} style={{marginTop: 14}}>
            Verified, not promised.
          </Headline>
        </Reveal>
        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 26, minWidth: 0}}>
          <Counter value={192} label="scenarios" delay={2} />
          <Counter value={192} suffix="/192" label="oracle replay" delay={6} />
          <Counter value={286} label="tests passing" delay={10} />
          <Counter value={92.85} suffix="%" label="coverage" delay={14} decimals={2} />
        </div>
        <Reveal delay={22} y={14} style={{marginTop: 14}}>
          <Body size={30} color={COLORS.muted}>
            4 domains × 4 conditions · paired bootstrap 95% CIs · language-fidelity metrics
          </Body>
        </Reveal>
        <Reveal delay={40} y={20} style={{marginTop: box.portrait ? 22 : 14}}>
          <Terminal />
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
