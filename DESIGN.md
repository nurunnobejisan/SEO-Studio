---
version: alpha
name: SEO-Studio-design-analysis
description: "A dense, trustworthy audit-workspace canvas built around a light gray-blue surface (#f5f6f8 canvas, #ffffff surface), near-black slate text (#101828), and a single signature lime brand accent (#a3d11b) reserved for primary actions, active states, and scores. Dark mode inverts to a deep navy-black canvas (#0a0d14) with the same lime accent. Type is Geist Sans (Geist Mono for data/code) at 400–600 with tight tracking on headings. Cards are flat white panels with hairline borders (#e4e7ec) and a specular (border-only) shadow in light mode; elevation appears only for popovers/overlays. The system reads as a professional operator console, not a marketing page: data-dense tables, restrained motion (150–220ms, out-expo), and semantic status colors (error/warning/notice/success) doing the expressive work. Format follows VoltAgent/awesome-design-md; every token below is the token actually defined in src/app/globals.css and tailwind.config.ts — do not substitute a foreign brand palette."

colors:
  primary: "#a3d11b"
  on-primary: "#1a2300"
  primary-hover: "#82ab12"
  primary-soft: "rgb(163 209 27 / 0.14)"
  ink: "#101828"
  ink-muted: "#5d6b82"
  ink-subtle: "#98a2b3"
  canvas: "#f5f6f8"
  surface-1: "#ffffff"
  surface-2: "#f9fafb"
  hairline: "#e4e7ec"
  hairline-strong: "#d0d5dd"
  sidebar: "#171b26"
  sidebar-text: "#c9ced8"
  sidebar-active: "#2a3042"
  link: "#2563eb"
  semantic-error: "#e5484d"
  semantic-error-fg: "#b91c22"
  semantic-warning: "#f5a524"
  semantic-warning-fg: "#9a5b00"
  semantic-notice: "#3b82f6"
  semantic-notice-fg: "#1d4ed8"
  semantic-success: "#16a34a"
  semantic-success-fg: "#15803d"
  dark-canvas: "#0a0d14"
  dark-surface-1: "#111621"
  dark-surface-2: "#161c29"
  dark-hairline: "#232a38"
  dark-hairline-strong: "#344054"
  dark-ink: "#f2f4f7"
  dark-ink-muted: "#98a2b3"
  dark-ink-subtle: "#667085"
  dark-sidebar: "#0b0e15"
  dark-sidebar-active: "#1c2232"
  dark-link: "#6ea8fe"
  dark-semantic-error: "#f2555a"
  dark-semantic-error-fg: "#fea3a6"
  dark-semantic-warning: "#f7b955"
  dark-semantic-warning-fg: "#fdd68a"
  dark-semantic-notice: "#60a5fa"
  dark-semantic-notice-fg: "#93c5fd"
  dark-semantic-success: "#22c55e"
  dark-semantic-success-fg: "#86efac"

typography:
  display:
    fontFamily: Geist Sans
    fontSize: "clamp(1.75rem, 1.2rem + 1.6vw, 2.25rem)"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: Geist Sans
    fontSize: "clamp(1.25rem, 1.05rem + 0.6vw, 1.5rem)"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  heading:
    fontFamily: Geist Sans
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: Geist Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  table:
    fontFamily: Geist Sans
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0
  caption:
    fontFamily: Geist Sans
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: 0
  overline:
    fontFamily: Geist Sans
    fontSize: 11px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.06em"
  mono:
    fontFamily: Geist Mono
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0

rounded:
  sm: 6px
  md: 10px
  lg: 14px
  full: 9999px

spacing:
  card-padding: "16px–24px"
  panel-gap: "12px–16px"
  section-gap: "24px"

motion:
  easing: "cubic-bezier(0.2, 0.8, 0.2, 1) (telemetry / out-expo)"
  fast: 150ms
  panel: 220ms
---

# SEO-Studio® — Design System

> **Source of truth:** `src/app/globals.css` (`:root` / `.dark` CSS variables) +
> `tailwind.config.ts` (token mapping). This file is the agent-readable
> mirror of those tokens. **If this file and the code disagree, the code wins**
> — fix this file in the same change. Never hardcode a hex value in a
> component; reference the token (`bg-surface`, `text-text-muted`,
> `border-border`, `bg-brand`, …).
>
> Format: [VoltAgent/awesome-design-md](https://github.com/voltagent/awesome-design-md).
> Palette derived from this repo's own tokens — not imported from Stripe/Linear.

## Overview

SEO-Studio is an audit/operator workspace (SEO & GEO audits, schema tools,
reporting). The UI must feel precise, calm, and data-capable: light canvas,
white flat cards with hairline borders, one lime accent, semantic status
color for audit severity. Marketing-page flash (gradient headlines, glow,
oversized type) is off-brand here.

## Colors

| Role | Light | Dark | Token |
|---|---|---|---|
| Canvas (page bg) | `#f5f6f8` | `#0a0d14` | `--canvas` / `bg-canvas` |
| Surface (cards) | `#ffffff` | `#111621` | `--surface` / `bg-surface` |
| Surface-2 (inset) | `#f9fafb` | `#161c29` | `--surface-2` / `bg-surface-2` |
| Border (hairline) | `#e4e7ec` | `#232a38` | `--border` / `border-border` |
| Border-strong | `#d0d5dd` | `#344054` | `--border-strong` |
| Text | `#101828` | `#f2f4f7` | `--text` / `text-text` |
| Text-muted | `#5d6b82` | `#98a2b3` | `--text-muted` |
| Text-subtle | `#98a2b3` | `#667085` | `--text-subtle` |
| Brand (lime, primary CTA) | `#a3d11b` | `#a3d11b` | `--brand` / `bg-brand` |
| On-brand text | `#1a2300` | `#1a2300` | `--brand-fg` |
| Link | `#2563eb` | `#6ea8fe` | `--link` |
| Error | `#e5484d` (fg `#b91c22`) | `#f2555a` (fg `#fea3a6`) | `--error` |
| Warning | `#f5a524` (fg `#9a5b00`) | `#f7b955` (fg `#fdd68a`) | `--warning` |
| Notice | `#3b82f6` (fg `#1d4ed8`) | `#60a5fa` (fg `#93c5fd`) | `--notice` |
| Success | `#16a34a` (fg `#15803d`) | `#22c55e` (fg `#86efac`) | `--success` |
| Sidebar | `#171b26` | `#0b0e15` | `--sidebar` |

Rules:
- Brand lime is the **single** chromatic accent. Use it for the primary CTA,
  active nav, focus, and good-score affordances — never as a background wash
  for large areas, never in a gradient.
- Status soft backgrounds (`--error-soft`, `--success-soft`, …) pair with
  their `-fg` text color. Do not invent new status colors.
- Legacy ramps (`brand-500…950`, `hilton`, `shadow-card/glow`, …) in
  `tailwind.config.ts` exist only for unmigrated components. New code must
  use the CSS-variable tokens above.

## Typography

- Sans: Geist Sans (`--font-geist-sans`, fallback system-ui). Mono: Geist Mono.
- Scale: `display` (clamp 28–36px, 600, −0.025em) · `title` (clamp 20–24px,
  600, −0.02em) · `heading` (16px/600) · `body` (14px/400) · `table`
  (13px/400) · `caption` (12px/500) · `overline` (11px/600, +0.06em).
- Headings: `letter-spacing: -0.02em`, `text-wrap: balance`.
- Body: `font-feature-settings: "cv11", "ss01"`, optimizeLegibility.
- Numbers/scores/URLs in data-dense views: mono or tabular figures, `table` size.

## Shape, elevation, layout

- Radius: `sm` 6px · default/md 10px · `lg` 14px · `full` for pills/avatars.
- Shadows: `specular` (flat in light, inset top-highlight in dark) for cards;
  `pop` for popovers/menus; `overlay` for dialogs/sheets. No colored glows.
- Dark mode is class-based (`darkMode: "class"`); components must work in
  both modes through tokens — no `dark:` one-off hex duplication.
- Density is a feature: 13–14px body/table text, compact card padding,
  hairline dividers. Do not inflate spacing to marketing-page scale.

## Motion

- Easing `cubic-bezier(0.2, 0.8, 0.2, 1)` (`telemetry`/`out-expo`).
- Durations: `fast` 150ms (hover/focus), `panel` 220ms (panel/dialog enter,
  `animate-fade-in`). Respect `prefers-reduced-motion` for non-essential motion.
- Loading: `<Spinner />` from `src/components/ui/skeleton.tsx` (sizes
  `sm`/`md`/`lg`) plus skeleton blocks — never a blank freeze.

## Components (existing primitive layer)

Primitives live in `src/components/ui/` (Radix-based): `button`, `card`,
`dialog`, `sheet`, `tabs`, `select`, `dropdown-menu`, `popover`, `tooltip`,
`input`, `textarea`, `checkbox`, `radio-group`, `switch`, `badge`, `avatar`,
`breadcrumb`, `command`, `kbd`, `separator`, `toast`, and `Spinner`/`Skeleton`
in `skeleton.tsx`. Compose these; do not hand-roll one-off buttons/modals.

## Do / Don't (anti-slop)

- ✅ Clean inline SVG icons (existing icon set) at consistent stroke/size.
- ❌ No purple-to-blue (or any) gradient text headlines.
- ❌ No emoji icon tiles above feature headings.
- ❌ No glassmorphism/blur orbs, glow shadows, or gradient hero washes.
- ❌ No hardcoded hex/rgba in components — tokens only.
- ❌ No `user-scalable=no` / `maximum-scale=1` — zoom stays enabled.
- ✅ Every interactive target ≥ 24×24px (44×44px on touch/mobile);
  close (`X`) buttons must sit fully inside their card/dialog.
- ✅ Async actions show explicit `<Spinner />` pending state and disable
  re-submission while pending.
