import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {COLORS, FONTS, SAFE} from '../theme';

const Check: React.FC<{ok: boolean}> = ({ok}) => (
  <div
    style={{
      width: 64,
      height: 64,
      borderRadius: '50%',
      border: `2px solid ${ok ? COLORS.emerald : COLORS.sun}`,
      background: ok ? 'rgba(16,185,129,0.14)' : 'rgba(244,42,65,0.12)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: ok ? COLORS.emerald : COLORS.sun,
      fontSize: 40,
      fontFamily: FONTS.inter,
      fontWeight: 700,
    }}
  >
    {ok ? '✓' : '✕'}
  </div>
);

export const S3: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const rightOpacity = interpolate(frame, [96, 126], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const leftFade = interpolate(frame, [110, 150], [1, 0.44], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={getSceneDuration('S3')} glow="green" sunOpacity={0.2}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: SAFE, paddingTop: box.top}}>
        <Reveal delay={2} y={24}>
          <Eyebrow>The scoring rule</Eyebrow>
        </Reveal>
        <Reveal delay={12} y={30} audit="S3 headline">
          <Headline size={70} style={{marginTop: box.portrait ? 20 : 12, maxWidth: box.width - 40}}>
            Sounding polite earns nothing.
          </Headline>
        </Reveal>
        <div style={{display: 'flex', gap: 24, marginTop: box.portrait ? 60 : 18}}>
          <div style={{flex: 1, opacity: leftFade}}>
            <Reveal delay={48} y={26}>
              <GlassCard style={{minHeight: box.portrait ? 340 : 240, padding: box.portrait ? 28 : 18}}>
                <div style={{fontSize: 34, color: COLORS.muted, letterSpacing: 2, fontFamily: FONTS.inter}}>
                  POLITE REPLY
                </div>
                <div style={{marginTop: box.portrait ? 28 : 16, fontSize: box.portrait ? 42 : 34, lineHeight: 1.3, color: COLORS.text, fontFamily: FONTS.inter}}>
                  “Sorry for the inconvenience. Let me check that for you.”
                </div>
                <div style={{marginTop: box.portrait ? 34 : 16}}>
                  <Check ok={false} />
                </div>
              </GlassCard>
            </Reveal>
          </div>
          <div style={{flex: 1, opacity: rightOpacity}}>
            <Reveal delay={104} y={26}>
              <GlassCard accent style={{minHeight: box.portrait ? 340 : 240, padding: box.portrait ? 28 : 18}}>
                <div style={{fontSize: 34, color: COLORS.emerald, letterSpacing: 2, fontFamily: FONTS.inter}}>
                  DATABASE STATE
                </div>
                <div style={{marginTop: box.portrait ? 22 : 14}}>
                  <Mono size={36}>
                    {'balance   → 450\ntransfer  → 500\nstatus    → success'}
                  </Mono>
                </div>
                <div style={{marginTop: box.portrait ? 26 : 16}}>
                  <Check ok />
                </div>
              </GlassCard>
            </Reveal>
          </div>
        </div>
        <Reveal delay={170} y={20} style={{marginTop: box.portrait ? 46 : 12}}>
          <Body size={42} color={COLORS.gold}>
            Correct state. Required info. Every time.
          </Body>
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
