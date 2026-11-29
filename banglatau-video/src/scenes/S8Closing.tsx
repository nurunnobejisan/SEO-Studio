import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline, Mono} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS} from '../theme';

const DURATION = 84;

export const S8: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const fade = interpolate(frame, [DURATION - 46, DURATION], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={DURATION} glow="sun" sunOpacity={0.62}>
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: box.right,
          paddingTop: box.top + (box.portrait ? 150 : 90),
          opacity: fade,
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <Reveal delay={0} y={22}>
          <Eyebrow align="center">Introducing</Eyebrow>
        </Reveal>
        <Reveal delay={8} y={28}>
          <Headline size={86} align="center" style={{marginTop: 24}}>
            BanglaTau v2.0.0
          </Headline>
        </Reveal>
        <Reveal delay={20} y={18}>
          <div
            style={{
              marginTop: 26,
              width: 180,
              height: 3,
              background: `linear-gradient(90deg, transparent, ${COLORS.gold}, transparent)`,
            }}
          />
        </Reveal>
        <Reveal delay={28} y={20}>
          <Mono size={40} align="center" style={{marginTop: 30, color: COLORS.white}}>
            github.com/nurunnobejisan/BanglaTau
          </Mono>
        </Reveal>
        <Reveal delay={38} y={20}>
          <Body size={44} align="center" style={{marginTop: 40}}>
            Built in Bangladesh, for the world.
          </Body>
        </Reveal>
        <Reveal delay={48} y={16}>
          <Body
            size={38}
            align="center"
            color={COLORS.gold}
            style={{marginTop: 54, fontFamily: FONTS.inter, fontWeight: 700}}
          >
            Nurunnobe Jisan
          </Body>
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
