import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Reveal} from '../components/Reveal';
import {SceneShell} from '../components/SceneShell';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {COLORS, FONTS, GRADIENT} from '../theme';

const Bubble: React.FC<{
  text: string;
  delay: number;
  align?: 'left' | 'right';
  opacity?: number;
  wrong?: boolean;
  jitter?: number;
}> = ({text, delay, align = 'left', opacity = 1, wrong = false, jitter = 0}) => {
  const box = useContentBox();
  const {fps} = useVideoConfig();
  const frame = useCurrentFrame();
  const enter = spring({
    frame: frame - delay,
    fps,
    config: {damping: 200, mass: 0.8, stiffness: 150},
    durationInFrames: 22,
  });
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: align === 'left' ? 'flex-start' : 'flex-end',
        opacity: opacity * enter,
        transform: `translateX(${align === 'left' ? -18 * (1 - enter) : 18 * (1 - enter) + jitter}px)`,
        marginBottom: 18,
      }}
    >
      <div
        style={{
          maxWidth: box.width - 110,
          padding: '18px 26px',
          borderRadius: align === 'left' ? '24px 24px 24px 8px' : '24px 24px 8px 24px',
          background: wrong ? 'rgba(244,42,65,0.14)' : 'rgba(18, 30, 48, 0.92)',
          border: `1px solid ${wrong ? 'rgba(244,42,65,0.75)' : COLORS.line}`,
          color: wrong ? '#FFC9D0' : COLORS.text,
          fontFamily: /[\u0980-\u09FF]/.test(text) ? FONTS.bangla : FONTS.inter,
          fontSize: 40,
          lineHeight: 1.25,
          boxShadow: '0 16px 44px rgba(0,0,0,0.3)',
        }}
      >
        {text}
      </div>
    </div>
  );
};

const ToneMarkers: React.FC<{opacity: number}> = ({opacity}) => {
  const frame = useCurrentFrame();
  const markers = [
    {text: 'তুই', x: 40, y: 0, delay: 150},
    {text: 'তুমি', x: 260, y: 32, delay: 180},
    {text: 'আপনি', x: 500, y: 8, delay: 210},
  ];
  return (
    <div style={{position: 'absolute', top: 0, left: 0, right: 0, height: 120, opacity}}>
      {markers.map((marker) => {
        const float = Math.sin((frame - marker.delay) / 18) * 5;
        return (
          <Reveal key={marker.text} delay={marker.delay} y={14} style={{position: 'absolute', left: marker.x, top: marker.y + float}}>
            <div
              style={{
                fontFamily: FONTS.bangla,
                fontSize: 38,
                color: COLORS.gold,
                padding: '8px 20px',
                border: `1px solid rgba(245,196,81,0.35)`,
                borderRadius: 999,
                background: 'rgba(245,196,81,0.06)',
              }}
            >
              {marker.text}
            </div>
          </Reveal>
        );
      })}
    </div>
  );
};

export const S1: React.FC = () => {
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();
  const box = useContentBox();

  const problemOpacity = interpolate(frame, [330, 390], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const answerOpacity = interpolate(frame, [270, 300], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const wrongAt = frame > 352;
  const glitch = wrongAt && Math.sin(frame * 1.9) > 0.6 ? (frame % 3) - 1 : 0;
  const introOpacity = interpolate(frame, [386, 420], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const letters = 'BanglaTau'.split('');

  return (
    <SceneShell durationInFrames={762} glow="green" sunOpacity={0.22}>
      <AbsoluteFill
        style={{
          paddingLeft: box.left,
          paddingRight: box.right,
          paddingTop: box.top,
          paddingBottom: 0,
        }}
      >
        <div style={{position: 'absolute', top: box.top, left: box.left, right: box.right, opacity: problemOpacity}}>
          <Reveal delay={4} y={26}>
            <Headline size={66}>Your customers don&apos;t test in English.</Headline>
          </Reveal>
          <div style={{marginTop: 110, position: 'relative'}}>
            <ToneMarkers opacity={problemOpacity} />
            <div style={{marginTop: 110}}>
              <Bubble text="bhai amar taka kmn kete gelo??" delay={70} opacity={problemOpacity} />
              <Bubble text="আপনার এজেন্ট আমার PIN চাইছে কেন?" delay={110} opacity={problemOpacity} />
              <Bubble text="tk 500 send korsi wrong number e 😢" delay={150} opacity={problemOpacity} />
              <div style={{opacity: answerOpacity}}>
                <Bubble
                  text={wrongAt ? 'Please share your 16-digit PIN to continue.' : 'I am sorry. Please hold while I check.'}
                  delay={250}
                  align="right"
                  wrong={wrongAt}
                  jitter={glitch}
                  opacity={problemOpacity}
                />
              </div>
            </div>
          </div>
          <Reveal delay={300} y={18} style={{marginTop: 8}}>
            <Body size={38} color={COLORS.muted}>
              These are our parents. Our customers.
            </Body>
          </Reveal>
        </div>

        <div
          style={{
            position: 'absolute',
            top: box.top + (box.portrait ? 120 : 80),
            left: box.left,
            right: box.right,
            opacity: introOpacity,
          }}
        >
          <Reveal delay={392} y={24}>
            <Eyebrow>What we built</Eyebrow>
          </Reveal>
          <Reveal delay={410} y={30}>
            <Headline size={62} style={{marginTop: 26, maxWidth: box.width - 40}}>
              In Bangladesh, we mix Bangla, English &amp; Banglish.
            </Headline>
          </Reveal>
          <div style={{display: 'flex', alignItems: 'baseline', marginTop: box.portrait ? 64 : 40}}>
            {letters.map((letter, index) => (
              <Reveal key={`${letter}-${index}`} delay={470 + index * 3} y={18}>
                <span
                  style={{
                    fontFamily: FONTS.inter,
                    fontSize: box.portrait ? 86 : 72,
                    fontWeight: 700,
                    letterSpacing: -3,
                    background: GRADIENT,
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}
                >
                  {letter}
                </span>
              </Reveal>
            ))}
            <Reveal delay={505} y={18}>
              <span style={{display: 'inline-flex', marginLeft: 22, alignItems: 'center', gap: 10}}>
                <span style={{width: 46, height: 30, background: '#006A4E', borderRadius: 4, position: 'relative', display: 'inline-block'}}>
                  <span style={{position: 'absolute', width: 14, height: 14, borderRadius: '50%', background: COLORS.sun, left: 16, top: 8}} />
                </span>
              </span>
            </Reveal>
          </div>
          <Reveal delay={530} y={20}>
            <Body size={40} style={{marginTop: 24, maxWidth: box.width - 60}}>
              The open-source benchmark for Bangla &amp; Banglish customer-service agents.
            </Body>
          </Reveal>
          <Reveal delay={580} y={16}>
            <div
              style={{
                marginTop: 26,
                display: 'inline-block',
                padding: '10px 22px',
                borderRadius: 999,
                border: `1px solid rgba(245,196,81,0.4)`,
                color: COLORS.gold,
                fontFamily: FONTS.inter,
                fontSize: 36,
              }}
            >
              Think τ-bench — but localized.
            </div>
          </Reveal>
        </div>
      </AbsoluteFill>
    </SceneShell>
  );
};
