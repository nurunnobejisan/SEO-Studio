import React from 'react';
import {useVideoConfig} from 'remotion';
import {COLORS, FONTS, hasBengali} from '../theme';

export const useTypeScale = () => {
  const {height} = useVideoConfig();
  return height < 1200 ? 0.88 : 1;
};

type TextProps = {
  children: React.ReactNode;
  style?: React.CSSProperties;
  color?: string;
  align?: 'left' | 'center' | 'right';
};

export const Headline: React.FC<TextProps & {size?: number; weight?: number}> = ({
  children,
  style,
  color = COLORS.white,
  align = 'left',
  size = 76,
  weight = 700,
}) => {
  const scale = useTypeScale();
  const text = typeof children === 'string' ? children : '';
  return (
    <div
      style={{
        fontFamily: hasBengali(text) ? FONTS.bangla : FONTS.inter,
        fontSize: Math.round(size * scale),
        fontWeight: weight,
        letterSpacing: -0.025 * Math.round(size * scale),
        lineHeight: 1.1,
        color,
        textAlign: align,
        textShadow: '0 8px 40px rgba(0,0,0,0.35)',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Body: React.FC<TextProps & {size?: number; weight?: number}> = ({
  children,
  style,
  color = COLORS.text,
  align = 'left',
  size = 42,
  weight = 400,
}) => {
  const scale = useTypeScale();
  const text = typeof children === 'string' ? children : '';
  return (
    <div
      style={{
        fontFamily: hasBengali(text) ? FONTS.bangla : FONTS.inter,
        fontSize: Math.round(size * scale),
        fontWeight: weight,
        lineHeight: 1.35,
        color,
        textAlign: align,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Eyebrow: React.FC<TextProps> = ({
  children,
  style,
  color = COLORS.gold,
  align = 'left',
}) => {
  const scale = useTypeScale();
  const text = typeof children === 'string' ? children : '';
  return (
    <div
      style={{
        fontFamily: hasBengali(text) ? FONTS.bangla : FONTS.inter,
        fontSize: Math.round(34 * scale),
        fontWeight: 700,
        letterSpacing: 2.4,
        textTransform: 'uppercase',
        color,
        textAlign: align,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Mono: React.FC<TextProps & {size?: number}> = ({
  children,
  style,
  color = COLORS.emerald,
  align = 'left',
  size = 38,
}) => {
  const scale = useTypeScale();
  return (
    <div
      style={{
        fontFamily: FONTS.mono,
        fontSize: Math.round(size * scale),
        lineHeight: 1.3,
        color,
        textAlign: align,
        whiteSpace: 'pre',
        ...style,
      }}
    >
      {children}
    </div>
  );
};
