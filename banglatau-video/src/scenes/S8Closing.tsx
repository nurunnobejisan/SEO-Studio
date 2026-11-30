import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {CAPTION_ZONE_HEIGHT} from '../scenes';
import {COLORS, FONTS, SAFE} from '../theme';

export const S8: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const duration = getSceneDuration('S8');
  // Hold the complete card until the final half second.
  const fade = interpolate(frame, [duration - 15, duration], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={duration} glow="brand">
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: SAFE,
          paddingTop: box.top,
          paddingBottom: CAPTION_ZONE_HEIGHT,
          opacity: fade,
          justifyContent: 'center',
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <Reveal delay={0} y={12} audit="S8 introducing">
          <Eyebrow align="center">Introducing</Eyebrow>
        </Reveal>
        <Reveal delay={4} y={12} audit="S8 title">
          <Headline size={86} align="center" style={{marginTop: 20}}>
            BanglaTau v2.0.0
          </Headline>
        </Reveal>
        <Reveal delay={8} y={12}>
          <div
            style={{
              marginTop: 22,
              width: 180,
              height: 3,
              background: `linear-gradient(90deg, transparent, ${COLORS.gold}, transparent)`,
            }}
          />
        </Reveal>
        <Reveal delay={12} y={12} audit="S8 github">
          <Mono size={40} align="center" style={{marginTop: 24, color: COLORS.white}}>
            github.com/nurunnobejisan/BanglaTau
          </Mono>
        </Reveal>
        <Reveal delay={16} y={12} audit="S8 tagline">
          <Body size={44} align="center" style={{marginTop: 32}}>
            Built in Bangladesh, for the world.
          </Body>
        </Reveal>
        <Reveal delay={20} y={12} audit="S8 author">
          <Body
            size={38}
            align="center"
            color={COLORS.gold}
            style={{marginTop: 38, fontFamily: FONTS.inter, fontWeight: 700}}
          >
            Nurunnobe Jisan
          </Body>
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
