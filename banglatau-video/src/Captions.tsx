import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import captionsJson from './captions.json';
import {CAPTION_ZONE_HEIGHT, CAPTION_ZONE_HEIGHT_SQUARE, FPS} from './scenes';
import {COLORS, FONTS, hasBengali} from './theme';

type CaptionWord = {
  text: string;
  startMs: number;
  endMs: number;
};

type CaptionData = {
  text: string;
  startMs: number;
  endMs: number;
  words: CaptionWord[];
  lines: number[][];
};

const captions = captionsJson as CaptionData[];
const FONT_SIZE = 42;
const LINE_HEIGHT = 54;

const formatTime = (ms: number) => {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
};

export const getSrt = () =>
  captions
    .map(
      (caption, index) =>
        `${index + 1}\n${formatTime(caption.startMs)} --> ${formatTime(caption.endMs)}\n${caption.text}\n`,
    )
    .join('\n');

export const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const {height} = useVideoConfig();
  const ms = (frame / FPS) * 1000;
  const active = captions.find((caption) => ms >= caption.startMs && ms <= caption.endMs + 100);

  if (!active) return null;

  const fadeIn = interpolate(ms, [active.startMs, active.startMs + 100], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(ms, [active.endMs, active.endMs + 100], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const zoneHeight = height > 1200 ? CAPTION_ZONE_HEIGHT : CAPTION_ZONE_HEIGHT_SQUARE;

  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        data-audit="caption"
        data-audit-zone={zoneHeight}
        style={{
          position: 'absolute',
          left: 64,
          right: 64,
          bottom: 72,
          display: 'flex',
          justifyContent: 'center',
          opacity: fadeIn * fadeOut,
        }}
      >
        <div
          style={{
            background: 'rgba(5, 9, 16, 0.82)',
            border: '1px solid rgba(234, 240, 246, 0.14)',
            borderRadius: 24,
            padding: '14px 24px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.42)',
            maxWidth: '100%',
          }}
        >
          {active.lines.slice(0, 2).map((line, lineIndex) => (
            <div
              key={lineIndex}
              style={{
                height: LINE_HEIGHT,
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {line.map((wordIndex, wordIndexInLine) => {
                const word = active.words[wordIndex];
                if (!word) return null;
                const isCurrent = ms >= word.startMs && ms < word.endMs;
                return (
                  <span
                    key={`${lineIndex}-${wordIndexInLine}`}
                    style={{
                      fontFamily: hasBengali(word.text) ? FONTS.bangla : FONTS.inter,
                      fontSize: FONT_SIZE,
                      fontWeight: 600,
                      lineHeight: `${LINE_HEIGHT}px`,
                      color: isCurrent ? COLORS.gold : COLORS.white,
                      marginRight: 10,
                      textShadow: '0 2px 12px rgba(0,0,0,0.55)',
                      transition: 'none',
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
