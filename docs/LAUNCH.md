# Community Launch Templates (Phase 6 — Honest, Non-Spammy Outreach)

> **These are templates, not auto-posted copy.** Replace `YOUR_USERNAME` with your
> GitHub user/org, verify every claim against the current release, and read each
> community's rules (r/opensource, r/TechSEO, r/webdev, your GitHub Discussions
> guidelines). Share once per relevant place, lead with value, and **don't spam**
> or cross-post identical text. No fabricated metrics, rankings, or citations.

The launch copy below is written for **SEO-Studio itself** and is accurate for
this repository. Note in particular that this repo is richer than a minimal
template: it is **local-first** with **optional** durable storage
(`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`), and its Chrome extension talks to
`/api/full-audit`. Don't claim blanket "100% local / nothing stored on a server"
for the whole app. The newly added `src/core/auditRunner.ts` engine is, however,
**stateless** and supports passing pre-rendered `html` / `visibleText`, and it
stores nothing.

---

## 1. Developer & Technical SEO Communities

**Where:** r/opensource · r/TechSEO · r/webdev · your GitHub Discussions

### Title

I built SEO-Studio: a free, open-source SEO & AI-search readiness auditor focused on transparent fixes instead of mystery scores

### Body

Hi everyone,

I've been working on **SEO-Studio**, an open-source SEO and AI-search (GEO)
auditing tool. It runs as a web app + Chrome extension (so you can audit staging
or hard-to-reach pages) and exports clean Markdown/JSON reports.

> A free, open-source SEO and AI-search readiness audit for independent
> websites—with a focus on practical fixes, not mysterious scores.

One thing that always frustrated me with existing auditors is getting a vague
`72/100` score without knowing which checks are deterministic specs versus
guesswork. In SEO-Studio:

- **Every check is labeled either `rules-based`** (HTML/HTTP/encoding/JSON-LD
  verification) **or `interpretive`** (structural clarity heuristics for AI
  answer engines), with copy-pasteable `how to fix`. No black-box vanity score,
  and no claim that passing implies rankings or AI citations.
- **It includes a dedicated Bangla & Multilingual SEO pack** catching legacy
  ANSI/Bijoy/SutonnyMJ encoding traps, Unicode NFC normalization issues,
  `hreflang` + `x-default` mistakes, and grapheme-accurate Bangla title lengths
  (`Intl.Segmenter`).
- **Honest failure states:** blocked bots (403/429), timeouts, or empty documents
  return an actionable error instead of a fake "passing" audit.
- **Privacy & honesty:** local-first, nothing fabricated, no private data
  committed; durable storage is **optional**, and the bundled `auditRunner`
  engine is stateless. No ranking/citation guarantees.

**Repo & sample report:**
https://github.com/YOUR_USERNAME/SEO-Studio ·
https://github.com/YOUR_USERNAME/SEO-Studio/blob/main/samples/sample-audit-report.md

Specific feedback I'd love: if you audit one of your own pages, which finding
felt immediately actionable, and which check felt noisy or unclear? Honest
critique helps a ton!

---

## 2. What I'm explicitly NOT claiming

- ❌ No guaranteed rankings, no "AI citation" promises, no opaque scores.
- ❌ No claim that the whole app stores nothing; durable storage is **optional**,
  and I won't claim the existing Chrome extension is purely offline.
- ❌ No claim of backlink authority, SERP rank tracking, or JS-SPA rendering
  without a browser/extension.
- ❌ No fabricated users, stars, or adoption numbers.
