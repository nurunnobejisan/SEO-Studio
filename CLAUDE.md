# SEO-Studio — Frontend Design Engineering Rules (Score 98/100 Pipeline)

Stack: Next.js (App Router) + Tailwind CSS + Radix UI primitives
(`src/components/ui/`). Dev server: `npm run dev` → http://localhost:3000
(main checkout convention: `next dev -p 3199` → http://localhost:3199).
GitHub: https://github.com/nurunnobejisan/SEO-Studio

Installed design skills & tooling (see "Skills & MCP" below):
Awesome DESIGN.md · Impeccable · Taste Skill · Vercel Web Design Guidelines ·
Playwright MCP.

## 1. DESIGN SYSTEM GROUNDING (Awesome DESIGN.md)

- Always read `./DESIGN.md` before creating or modifying any UI component.
- `DESIGN.md` mirrors the tokens defined in `src/app/globals.css`
  (`:root` / `.dark`) and mapped in `tailwind.config.ts`. If they disagree,
  the **code wins** — update `DESIGN.md` in the same change.
- Strictly enforce the exact hex colors, typography scale, spacing tokens,
  border radius, and shadow tokens defined in `./DESIGN.md`
  (brand `#a3d11b`, radius 6/10/14px, shadows `specular`/`pop`/`overlay`,
  Geist Sans/Mono). Never hardcode hex/rgba in components — use tokens
  (`bg-surface`, `text-text-muted`, `border-border`, `bg-brand`, …).
- Compose existing primitives from `src/components/ui/` (Radix-based:
  button, card, dialog, tabs, select, …). Do not hand-roll one-off
  buttons, modals, or dropdowns.

## 2. ANTI-SLOP GOVERNANCE (Impeccable & Taste-Skill)

- Never use generic purple-to-blue gradient text headlines (no gradient
  text at all).
- Never place emoji icon tiles above feature headings; use clean SVG icons
  instead (the existing icon set, consistent stroke/size).
- No glassmorphism/blur orbs, glow shadows (`shadow-glow` is legacy-only),
  or gradient hero washes. Cards stay flat (`shadow-specular`) with hairline
  borders; elevation (`pop`/`overlay`) is only for popovers/dialogs.
- Run `/impeccable audit` and `/impeccable polish` across COMPONENTS,
  TYPOGRAPHY, and BACKGROUND layers before declaring UI work done.
- Respect calibrated Taste parameters (taste-skill sliders, 1–10):
  **BOLD / Design Variance = 4** (polished, conventional operator-console
  layouts — trust over novelty), **MOTION / Motion Intensity = 3**
  (150ms `fast` / 220ms `panel`, `cubic-bezier(0.2, 0.8, 0.2, 1)` only),
  **DENSITY / Visual Density = 7** (data-dense professional tool: 13–14px
  table/body type, compact cards). Adjust these three numbers here first,
  then keep components consistent with them.

## 3. UX & ACCESSIBILITY AUDIT (Vercel Web Design Guidelines)

Source: https://github.com/vercel-labs/web-interface-guidelines
(skill: `web-design-guidelines`).

- Every interactive button or close icon must have a minimum hit target of
  24×24px (44×44px on mobile touch targets). Close (`X`) buttons must sit
  fully inside their card/dialog — no overflow, no overlap with text.
- Never disable browser zoom (`user-scalable=no` or `maximum-scale=1` is
  strictly forbidden — this repo has none; keep it that way).
- Every async form submission or action button must display an explicit
  `<Spinner />` loading state while pending (`Spinner` lives in
  `src/components/ui/skeleton.tsx`; sizes `sm`/`md`/`lg`). Disable
  re-submission while pending; surface errors with the `error` token,
  not a silent failure.
- Both light and dark (`class`) modes must work through tokens — verify
  new UI in dark mode too. Respect `prefers-reduced-motion`.

## 4. CLOSED-LOOP BROWSER QA (Microsoft Playwright MCP)

Server configured in `./.mcp.json` (`playwright` →
`npx -y @playwright/mcp@latest`; originally:
`claude mcp add playwright npx '@playwright/mcp@latest'`).

- After building or updating any page: `npm run dev`, then open the live
  URL http://localhost:3000 (or http://localhost:3199 if started with
  `-p 3199`) with Playwright MCP.
- Click interactive buttons, take a real browser screenshot
  (`take_screenshot`), verify that no close (`X`) button or CTA overflows
  its card or overlaps text, and check the pending `<Spinner />` state on
  async actions.
- Fix all visual bugs found, re-screenshot, and only then complete the task.

## Skills & MCP (install once, per developer)

```bash
# 1. DESIGN.md — already at repo root (derived from this repo's tokens;
#    format: https://github.com/voltagent/awesome-design-md)
# 2. Impeccable — https://github.com/pbakaus/impeccable
npx skills add pbakaus/impeccable
# 3. Taste Skill — https://github.com/leonxlnx/taste-skill
npx skills add Leonxlnx/taste-skill
# 4. Vercel Web Design Guidelines — https://github.com/vercel-labs/agent-skills
npx skills add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines
# 5. Playwright MCP — https://github.com/microsoft/playwright-mcp
#    Project config committed in ./.mcp.json; or per-user Claude registration:
claude mcp add playwright npx '@playwright/mcp@latest'
```

Official links: https://github.com/voltagent/awesome-design-md ·
https://github.com/pbakaus/impeccable (https://impeccable.style/) ·
https://github.com/leonxlnx/taste-skill (https://www.tasteskill.dev/) ·
https://github.com/vercel-labs/agent-skills ·
https://github.com/microsoft/playwright-mcp
