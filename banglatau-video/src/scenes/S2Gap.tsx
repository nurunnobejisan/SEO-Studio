import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS, GRADIENT} from '../theme';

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
    <div style={{perspective: 1000, opacity: progress}}>
      <div style={{transform: `rotateY(${(1 - progress) * 68}deg)`}}>
        <GlassCard style={{height: boxHeight(portrait), display: 'flex', gap: 20, alignItems: 'center'}}>
          <Icon kind={kind} />
          <div>
            <div style={{fontFamily: FONTS.inter, fontSize: 42, fontWeight: 700, color: COLORS.white}}>{title}</div>
            <div style={{fontFamily: FONTS.inter, fontSize: 34, color: COLORS.muted, marginTop: 6}}>{subtitle}</div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};

const boxHeight = (portrait: boolean) => (portrait ? 156 : 120);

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
        padding: portrait ? '12px 20px' : '8px 12px',
        borderRadius: 999,
        border: `1px solid rgba(244,42,65,0.5)`,
        background: 'rgba(244,42,65,0.09)',
        color: '#FFD6DC',
        fontSize: portrait ? 36 : 34,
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
  const failuresOpacity = interpolate(frame, [190, 214], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={360} glow="green" sunOpacity={0.18}>
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: 80,
          paddingTop: box.top,
        }}
      >
        <Reveal delay={2} y={24}>
          <Eyebrow>Four worlds</Eyebrow>
        </Reveal>
        <Reveal delay={12} y={28}>
          <Headline size={68} style={{marginTop: 20}}>
            Four domains. Real-world pain.
          </Headline>
        </Reveal>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 22,
            marginTop: box.portrait ? 52 : 34,
          }}
        >
          <DomainCard title="Shapla Pay" subtitle="mobile wallet" kind="wallet" delay={40} />
          <DomainCard title="KenaBazaar" subtitle="F-commerce" kind="shop" delay={54} />
          <DomainCard title="Kodom Bank PLC" subtitle="banking" kind="bank" delay={68} />
          <DomainCard title="Megh Telecom" subtitle="telecom" kind="telecom" delay={82} />
        </div>
        <Reveal delay={110} y={14} style={{marginTop: 20}}>
          <Body size={34} color={COLORS.gold}>All brands are synthetic and fictional.</Body>
        </Reveal>
        <div style={{position: 'absolute', left: box.left, right: 80, top: box.portrait ? 790 : 610, opacity: failuresOpacity}}>
          <Reveal delay={190} y={20}>
            <Body size={box.portrait ? 40 : 34} style={{marginBottom: box.portrait ? 20 : 10}}>What has to work, every time:</Body>
          </Reveal>
          <div style={{display: 'flex', gap: box.portrait ? 16 : 10, flexWrap: box.portrait ? 'wrap' : 'nowrap', maxWidth: box.width}}>
            <FailureChip text="Get the cash out — fail" delay={206} />
            <FailureChip text="Wrong number — fail" delay={222} />
            <FailureChip text="Cancel after dispatch — fail" delay={238} />
          </div>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
