import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {Reveal} from '../components/Reveal';
import {SceneShell} from '../components/SceneShell';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS} from '../theme';

export const S0: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const blackout = interpolate(frame, [0, 8], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={75} glow="sun" sunOpacity={0.55}>
      <AbsoluteFill style={{backgroundColor: '#000000', opacity: blackout}} />
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: box.right,
          paddingTop: box.top,
          paddingBottom: 0,
          justifyContent: 'flex-start',
        }}
      >
        <Reveal delay={2} y={20}>
          <Eyebrow style={{marginBottom: 28}}>The question we kept hearing</Eyebrow>
        </Reveal>
        <Reveal delay={10} y={32}>
          <Headline size={84}>Tested in English.</Headline>
        </Reveal>
        <Reveal delay={26} y={32}>
          <Headline size={84} color={COLORS.gold}>
            But do they understand us?
          </Headline>
        </Reveal>
        <Reveal delay={42} y={24}>
          <Body
            size={46}
            style={{
              fontFamily: FONTS.bangla,
              marginTop: 30,
              color: COLORS.text,
              opacity: 0.92,
            }}
          >
            কিন্তু আমাদের কথা কি বোঝে?
          </Body>
        </Reveal>
        <Reveal delay={52} y={16}>
          <div
            style={{
              marginTop: 34,
              width: 120,
              height: 3,
              background: `linear-gradient(90deg, ${COLORS.sun}, ${COLORS.gold})`,
            }}
          />
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
