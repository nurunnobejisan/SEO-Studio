import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#a3d11b',
          dark: '#8dba16',
          light: '#bcf21d',
          50: '#f6fbe8',
          100: '#eaf6c8',
        },
        navy: {
          900: '#0f172a',
          800: '#1B365D',
          700: '#2C5282',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'sans-serif'],
        display: ['var(--font-jakarta)', 'Plus Jakarta Sans', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 40px -10px rgba(163, 209, 27, 0.45)',
        card: '0 10px 30px -5px rgba(15, 23, 42, 0.06), 0 4px 12px -2px rgba(15, 23, 42, 0.03)',
      },
    },
  },
  plugins: [],
};

export default config;
