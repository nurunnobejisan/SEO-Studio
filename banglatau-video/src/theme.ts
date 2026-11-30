import {loadFont as loadInter} from '@remotion/google-fonts/Inter';
import {loadFont as loadHindSiliguri} from '@remotion/google-fonts/HindSiliguri';
import {loadFont as loadJetBrainsMono} from '@remotion/google-fonts/JetBrainsMono';

export const COLORS = {
  night: '#070B14',
  nightSoft: '#0B1220',
  green: '#006A4E',
  emerald: '#10B981',
  emeraldSoft: 'rgba(16, 185, 129, 0.16)',
  sun: '#F42A41',
  gold: '#F5C451',
  white: '#FFFFFF',
  text: '#EAF0F6',
  muted: '#9AAAC0',
  line: 'rgba(154, 170, 192, 0.22)',
  glass: 'rgba(12, 20, 34, 0.78)',
} as const;

const inter = loadInter('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin', 'latin-ext'],
});
const hind = loadHindSiliguri('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['bengali', 'latin', 'latin-ext'],
});
const mono = loadJetBrainsMono('normal', {
  weights: ['400', '700'],
  subsets: ['latin'],
});

export const FONTS = {
  inter: inter.fontFamily,
  bangla: hind.fontFamily,
  mono: mono.fontFamily,
} as const;

/** Minimum side margin and dev-audit safe area (CSS pixels). */
export const SAFE = 64;
export const GRADIENT = `linear-gradient(135deg, ${COLORS.green} 0%, ${COLORS.emerald} 100%)`;

export const hasBengali = (text: string) => /[\u0980-\u09FF]/.test(text);

export const fontFor = (text: string, kind: 'body' | 'headline' = 'body') =>
  hasBengali(text) ? FONTS.bangla : FONTS.inter;
