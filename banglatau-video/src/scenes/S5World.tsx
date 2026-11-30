import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {GlassCard, SceneShell} from '../components/SceneShell';
import {Reveal} from '../components/Reveal';
import {Body, Eyebrow, Headline} from '../components/Typography';
import {useContentBox} from '../layout';
import {getSceneDuration} from '../sceneTiming';
import {COLORS, FONTS, SAFE} from '../theme';

const CONDITIONS = [
  {code: 'C0', label: 'English', note: 'baseline'},
  {code: 'C1', label: 'Bangla user', note: 'localized'},
  {code: 'C2', label: 'Banglish', note: 'noisy code-mix'},
  {code: 'C3', label: 'Full Bangla', note: 'every turn'},
];

export const S5: React.FC = () => {
  const frame = useCurrentFrame();
  const box = useContentBox();
  const lineProgress = interpolate(frame, [60, 210], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <SceneShell durationInFrames={getSceneDuration('S5')} glow="green" sunOpacity={0.2}>
      <AbsoluteFill style={{paddingLeft: box.left, paddingRight: SAFE, paddingTop: box.top}}>
        <Reveal delay={2} y={24}>
          <Eyebrow>Four conditions</Eyebrow>
        </Reveal>
        <Reveal delay={12} y={28} audit="S5 headline">
          <Headline size={68} style={{marginTop: 20, maxWidth: box.width - 40}}>
            Where does language break your agent?
          </Headline>
        </Reveal>
        <div style={{position: 'relative', marginTop: box.portrait ? 76 : 48}}>
          <div
            style={{
              position: 'absolute',
              left: 40,
              right: 40,
              top: 84,
              height: 4,
              background: COLORS.line,
              borderRadius: 4,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 40,
              top: 84,
              height: 4,
              width: `calc((100% - 80px) * ${lineProgress})`,
              background: `linear-gradient(90deg, ${COLORS.green}, ${COLORS.emerald})`,
              borderRadius: 4,
              boxShadow: `0 0 26px ${COLORS.emerald}`,
            }}
          />
          <div style={{display: 'flex', justifyContent: 'space-between', position: 'relative'}}>
            {CONDITIONS.map((condition, index) => (
              <Reveal key={condition.code} delay={40 + index * 26} y={26} style={{width: 208}}>
                <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
                  <div
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      background: COLORS.nightSoft,
                      border: `2px solid ${COLORS.emerald}`,
                      color: COLORS.emerald,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: FONTS.inter,
                      fontWeight: 700,
                      fontSize: 36,
                      boxShadow: `0 0 0 8px rgba(16,185,129,0.08)`,
                    }}
                  >
                    {condition.code}
                  </div>
                  <GlassCard style={{marginTop: 34, width: 208, minHeight: 152, padding: 18}}>
                    <div style={{fontFamily: FONTS.inter, fontSize: 40, fontWeight: 700, color: COLORS.white, textAlign: 'center'}}>
                      {condition.label}
                    </div>
                    <div style={{fontFamily: FONTS.inter, fontSize: 34, color: COLORS.muted, textAlign: 'center', marginTop: 8}}>
                      {condition.note}
                    </div>
                  </GlassCard>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <Reveal delay={210} y={20} style={{marginTop: box.portrait ? 70 : 36}}>
          <Body size={42} color={COLORS.gold}>
            We see exactly where language breaks your agents.
          </Body>
        </Reveal>
      </AbsoluteFill>
    </SceneShell>
  );
};
