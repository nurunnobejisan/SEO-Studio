import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import captionsJson from '../public/captions.json';
import {COLORS, FONTS, hasBengali} from './theme';
import {FPS} from './timing';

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
};

const captions = captionsJson as CaptionData[];
const FONT_SIZE = 44;
const LINE_HEIGHT = 58;

const approximateWidth = (text: string) => {
  let units = 0;
  for (const character of text) {
    if (/[\u0980-\u09FF]/.test(character)) units += 0.92;
    else if (character === ' ') units += 0.3;
    else if (/[.,!?;:'"—–]/.test(character)) units += 0.27;
    else if (/[A-Z]/.test(character)) units += 0.64;
    else units += 0.53;
  }
  return units * FONT_SIZE;
};

const makeLines = (words: CaptionWord[], maxWidth: number) => {
  const lines: CaptionWord[][] = [[]];
  let width = 0;
  for (const word of words) {
    const wordWidth = approximateWidth(word.text) + 12;
    if (width + wordWidth > maxWidth && lines[lines.length - 1].length > 0) {
      lines.push([]);
      width = 0;
    }
    lines[lines.length - 1].push(word);
    width += wordWidth;
  }
  return lines;
};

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
  const {width, height} = useVideoConfig();
  const ms = (frame / FPS) * 1000;
  const active = captions.find(
    (caption) => ms >= caption.startMs - 60 && ms <= caption.endMs + 140,
  );

  if (!active) return null;

  const maxWidth = width - 160 - 56;
  let lines = makeLines(active.words, maxWidth);
  const currentLineIndex = Math.max(
    0,
    lines.findIndex((line) =>
      line.some((word) => ms >= word.startMs && ms < word.endMs),
    ),
  );
  if (lines.length > 2) {
    const start = Math.min(Math.max(0, currentLineIndex - 1), lines.length - 2);
    lines = lines.slice(start, start + 2);
  }

  const fadeIn = interpolate(ms, [active.startMs - 60, active.startMs + 120], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(ms, [active.endMs, active.endMs + 140], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        style={{
          position: 'absolute',
          left: 80,
          right: 80,
          bottom: height === 1080 ? 104 : 150,
          display: 'flex',
          justifyContent: 'center',
          opacity: fadeIn * fadeOut,
        }}
      >
        <div
          style={{
            background: 'rgba(5, 9, 16, 0.76)',
            border: '1px solid rgba(234, 240, 246, 0.12)',
            borderRadius: 26,
            padding: '16px 28px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.42)',
            backdropFilter: 'blur(14px)',
            maxWidth: width - 160,
          }}
        >
          {lines.map((line, lineIndex) => (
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
              {line.map((word, wordIndex) => {
                const isCurrent = ms >= word.startMs && ms < word.endMs;
                return (
                  <span
                    key={`${lineIndex}-${wordIndex}`}
                    style={{
                      fontFamily: hasBengali(word.text) ? FONTS.bangla : FONTS.inter,
                      fontSize: FONT_SIZE,
                      fontWeight: 600,
                      lineHeight: `${LINE_HEIGHT}px`,
                      color: isCurrent ? COLORS.gold : COLORS.white,
                      marginRight: 12,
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
