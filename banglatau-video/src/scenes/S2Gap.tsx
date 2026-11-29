import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {COLORS, FONTS, GRADIENT, SAFE} from '../theme';

const Icon: React.FC<{kind: 'wallet' | 'shop' | 'bank' | 'telecom'}> = ({kind}) => {
  const base: React.CSSProperties = {position: 'relative', width: 62, height: 62};
  if (kind === 'wallet')
    return (
      <div style={base}>
        <div style={{width: 62, height: 46, borderRadius: 12, background: GRADIENT, marginTop: 8}} />
        <div style={{position: 'absolute', right: 8, top: 20, width: 14, height: 14, borderRadius: '50%', background: COLORS.gold}} />
      </div>
    );
  if (kind === 'shop')
    return (
      <div style={base}>
        <div style={{width: 52, height: 52, borderRadius: 10, border: `4px solid ${COLORS.emerald}`, margin: 4}} />
        <div style={{position: 'absolute', left: 13, top: 4, width: 28, height: 12, borderTop: `4px solid ${COLORS.emerald}`, borderRadius: '14px 14px 0 0'}} />
      </div>
    );
  if (kind === 'bank')
    return (
      <div style={base}>
        <div style={{width: 0, height: 0, borderLeft: '31px solid transparent', borderRight: '31px solid transparent', borderBottom: `26px solid ${COLORS.emerald}`}} />
        <div style={{display: 'flex', gap: 6, justifyContent: 'center', marginTop: 6}}>
          {[0, 1, 2, 3].map((i) => <div key={i} style={{width: 8, height: 22, background: COLORS.green, borderRadius: 2}} />)}
        </div>
      </div>
    );
  return (
    <div style={{...base, display: 'flex', alignItems: 'flex-end', gap: 6, justifyContent: 'center'}}>
      {[20, 34, 48, 62].map((height, index) => (
        <div key={height} style={{width: 10, height, borderRadius: 6, background: index === 3 ? COLORS.gold : COLORS.emerald, opacity: 0.9}} />
      ))}
    </div>
  );
};

const cardHeight = (portrait: boolean) => (portrait ? 152 : 120);

const DomainCard: React.FC<{
  title: string;
  subtitle: string;
  kind: 'wallet' | 'shop' | 'bank' | 'telecom';
  delay: number;
}> = ({title, subtitle, kind, delay}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {portrait} = useContentBox();
  const progress = spring({
    frame: frame - delay,
    fps,
    config: {damping: 200, mass: 0.9, stiffness: 140},
    durationInFrames: 28,
  });
  return (
    <div style={{perspective: 1000, opacity: progress, minWidth: 0}}>
      <div style={{transform: `rotateY(${(1 - progress) * 68}deg)`}}>
        <GlassCard style={{height: cardHeight(portrait), display: 'flex', gap: 18, alignItems: 'center', minWidth: 0}}>
          <Icon kind={kind} />
          <div style={{minWidth: 0}}>
            <div style={{fontFamily: FONTS.inter, fontSize: 40, fontWeight: 700, color: COLORS.white}}>{title}</div>
            <div style={{fontFamily: FONTS.inter, fontSize: 32, color: COLORS.muted, marginTop: 6}}>{subtitle}</div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};

const FailureChip: React.FC<{text: string; delay: number}> = ({text, delay}) => {
  const frame = useCurrentFrame();
  const {portrait} = useContentBox();
  const opacity = interpolate(frame, [delay, delay + 16], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div
      style={{
        opacity,
        padding: portrait ? '12px 18px' : '8px 12px',
        borderRadius: 999,
        border: `1px solid rgba(244,42,65,0.5)`,
        background: 'rgba(244,42,65,0.09)',
        color: '#FFD6DC',
        fontSize: portrait ? 34 : 32,
        fontFamily: FONTS.inter,
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </div>
  );
};

export const S2: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const failuresOpacity = interpolate(frame, [390, 420], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={getSceneDuration('S2')} glow="green" sunOpacity={0.18}>
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: SAFE,
          paddingTop: box.top,
          paddingBottom: 0,
        }}
      >
        <Reveal delay={2} y={24} audit="S2 eyebrow">
          <Eyebrow>Four worlds</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={28} audit="S2 headline">
          <Headline size={68} style={{marginTop: 16}}>
            Four domains. Real-world pain.
          </Headline>
        </Reveal>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 20,
            marginTop: box.portrait ? 36 : 24,
            minWidth: 0,
          }}
        >
          <DomainCard title="Shapla Pay" subtitle="mobile wallet" kind="wallet" delay={34} />
          <DomainCard title="KenaBazaar" subtitle="F-commerce" kind="shop" delay={46} />
          <DomainCard title="Kodom Bank PLC" subtitle="banking" kind="bank" delay={58} />
          <DomainCard title="Megh Telecom" subtitle="telecom" kind="telecom" delay={70} />
        </div>

        {/* Stacked copy in normal flow: no absolute positioning, explicit gap. */}
        <div style={{display: 'flex', flexDirection: 'column', gap: box.portrait ? 24 : 14, marginTop: 24}}>
          <Reveal delay={205} y={14} audit="S2 fictional brands">
            <Body size={32} color={COLORS.gold}>All brands are synthetic and fictional.</Body>
          </Reveal>
          <div style={{display: 'flex', flexDirection: 'column', gap: 14, opacity: failuresOpacity}}>
            <Reveal delay={390} y={20} audit="S2 failure heading">
              <Body size={box.portrait ? 38 : 34}>What has to work, every time:</Body>
            </Reveal>
            <div style={{display: 'flex', gap: 14, flexWrap: 'wrap', maxWidth: box.width}}>
              <FailureChip text="Get the cash out — fail" delay={402} />
              <FailureChip text="Wrong number — fail" delay={440} />
              <FailureChip text="Cancel after dispatch — fail" delay={478} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
