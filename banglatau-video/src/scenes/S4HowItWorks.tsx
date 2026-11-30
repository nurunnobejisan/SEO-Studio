import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {COLORS, FONTS, GRADIENT, SAFE} from '../theme';

const Node: React.FC<{title: string; sub: string; delay: number; accent?: boolean}> = ({
  title,
  sub,
  delay,
  accent = false,
}) => (
  <Reveal delay={delay} y={22} audit={`S4 node ${title}`} style={{minWidth: 0}}>
    <div
      style={{
        height: 146,
        minWidth: 0,
        borderRadius: 24,
        background: accent ? GRADIENT : 'rgba(12,20,34,0.86)',
        border: `1px solid ${accent ? 'rgba(16,185,129,0.6)' : COLORS.line}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        padding: '0 10px',
        boxShadow: '0 20px 60px rgba(0,0,0,0.28)',
      }}
    >
      <div style={{fontFamily: FONTS.inter, fontSize: 36, fontWeight: 700, color: accent ? COLORS.night : COLORS.white}}>
        {title}
      </div>
      <div style={{fontFamily: FONTS.inter, fontSize: 30, color: accent ? COLORS.night : COLORS.muted, marginTop: 8}}>
        {sub}
      </div>
    </div>
  </Reveal>
);

const Arrow: React.FC<{delay: number; vertical?: boolean}> = ({delay, vertical = false}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [delay, delay + 20], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div
      style={{
        width: vertical ? '100%' : 32,
        height: vertical ? 30 : '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: progress,
        transform: vertical ? 'rotate(90deg)' : undefined,
      }}
    >
      <div style={{width: 28, height: 2, background: COLORS.emerald, position: 'relative'}}>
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
  const toolOpacity = interpolate(frame, [54, 76], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const checkScale = interpolate(frame, [84, 108], [0.7, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={getSceneDuration('S4')} glow="green" sunOpacity={0.18}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: SAFE, paddingTop: box.top}}>
        <Reveal delay={2} y={22} audit="S4 eyebrow">
          <Eyebrow>How it works</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={26} audit="S4 headline">
          <Headline size={64} style={{marginTop: 16}}>
            A tool call. A state change. A score.
          </Headline>
        </Reveal>
        {/* 2x2 pipeline: every track can shrink, so nothing exits the right margin. */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 32px minmax(0, 1fr)',
            gap: 14,
            marginTop: box.portrait ? 34 : 24,
            minWidth: 0,
            maxWidth: box.width,
          }}
        >
          <Node title="User" sub="Banglish" delay={20} />
          <Arrow delay={34} />
          <Node title="Agent" sub="localized" delay={44} />
          <div />
          <Arrow delay={58} vertical />
          <div />
          <Node title="Tool call" sub="executes" delay={70} accent />
          <Arrow delay={84} />
          <Node title="Database" sub="final state" delay={94} />
        </div>
        <div style={{opacity: toolOpacity, marginTop: box.portrait ? 28 : 20, minWidth: 0}}>
          <GlassCard style={{padding: '18px 22px', minWidth: 0}}>
            <Mono
              size={30}
              style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word'}}
            >
              {'transfer_money(amount=500)\n→ ✓ committed'}
            </Mono>
          </GlassCard>
        </div>
        <div
          data-audit="S4 score line"
          style={{
            marginTop: box.portrait ? 26 : 18,
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            transform: `scale(${checkScale})`,
          }}
        >
          <div
            style={{
              width: 54,
              height: 54,
              flexShrink: 0,
              borderRadius: '50%',
              background: 'rgba(16,185,129,0.16)',
              border: `2px solid ${COLORS.emerald}`,
              color: COLORS.emerald,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 34,
              fontFamily: FONTS.inter,
            }}
          >
            ✓
          </div>
          <Body size={38}>Scored on the final database state — not pretty words.</Body>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
