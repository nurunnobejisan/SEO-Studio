# SEO & AI Visibility (GEO) Studio

A 4-step hospitality SEO & Generative Engine Optimization (GEO) reporting platform that transforms raw Semrush and AI Visibility exports into standardized multi-tab Excel deliverables and a 6-slide executive PowerPoint + interactive web report.

## 4-Step Pipeline Architecture

1. **Step 1 — Organic Positions (`src/tasks/semrush-positions/`)**
   - Cleans raw Semrush Organic Positions exports and selects the Top 8–11 gained keywords for Slide 2.
   - Output: `{Property Name} - Organic Positions.xlsx`
2. **Step 2 — Referring Domains & Brand-Safety Crawler (`src/tasks/semrush-refdomains/`)**
   - Enforces `ascore > 6`, routes 2025 lost domains, concurrently crawls HTTP/HTTPS endpoints (8s timeout) to filter out dead, parked, spam, and unsafe domains, and computes Slide 3 KPIs + narrative copy.
   - Output: `{Property Name} - Referring Domains.xlsx`
3. **Step 3 — AI Visibility Metrics (`src/tasks/ai-visibility/`)**
   - Parses 20-query × 4-platform AI visibility exports, normalizes Share of Voice (100%), ranks Top 10 cited domains, and computes Visibility Score, Brand Sentiment (50 = neutral baseline), Brand Mentions, Pages Cited, and Topic scores.
   - Output: `{Property Name} - AI Visibility Metrics.xlsx`
4. **Step 4 — Visual Report & Deck Builder (`src/tasks/final-report/`)**
   - Generates the 6-slide executive PowerPoint deck and powers the interactive web report (`/report/[slug]`) and 4-step operator studio (`/studio`).
   - Output: `{Property Name} - Final SEO-GEO Analysis Report.pptx`

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000/studio](http://localhost:3000/studio) for the 4-step pipeline operator console, or [http://localhost:3000/report/demo](http://localhost:3000/report/demo) for the interactive client report viewer.

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
