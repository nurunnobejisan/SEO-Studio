<div align="center">

<h1>SEO &amp; GEO Studio</h1>

<p><strong>Universal SEO auditing, Generative Engine Optimization readiness, and client-ready reporting — in one workspace, with six vertical packs (Hotel &amp; Hospitality as Pack #1).</strong></p>

<p>
  <a href="https://github.com/nurunnobejisan/SEO-Studio/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/nurunnobejisan/SEO-Studio/ci.yml?style=flat-square&logo=githubactions&logoColor=white" alt="CI" /></a>
  <a href="https://seo-studio-one.vercel.app"><img src="https://img.shields.io/badge/live-app-0f172a?style=flat-square&logo=vercel&logoColor=white" alt="Live App" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e?style=flat-square&logo=opensourceinitiative&logoColor=white" alt="License: MIT" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-5.0.0-7c3aed?style=flat-square&logo=github&logoColor=white" alt="Version 5.0.0" /></a>
  <a href="https://nextjs.org"><img src="https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 14" /></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" /></a>
  <a href="https://www.python.org"><img src="https://img.shields.io/badge/Python-3.11+-3776ab?style=flat-square&logo=python&logoColor=white" alt="Python 3.11+" /></a>
  <a href="chrome-extension/"><img src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285f4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome MV3" /></a>
</p>

<p>
  <a href="https://seo-studio-one.vercel.app">Live application</a> ·
  <a href="https://seo-studio-one.vercel.app/seo-studio.zip">Download extension</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

</div>

---

> **A free, open-source SEO and AI-search readiness audit for independent websites—with a focus on practical fixes, not mysterious scores.**

<!--
  Placeholder / embed slot: drop a short demo GIF at docs/assets/seo-studio-demo.gif and uncomment the line below.
  ![SEO-Studio Demo](docs/assets/seo-studio-demo.gif)
-->

**Universal SEO auditing, Generative Engine Optimization readiness, and client-ready reporting — in one workspace, with six vertical packs (Hotel & Hospitality as Pack #1).**

**Problem:** auditing a site for technical SEO, schema and AI-search readiness usually means several tools and guessed numbers. SEO Studio crawls the page, labels each finding as measured, estimated or unavailable, and exports a client-ready report. Every check is labelled either **rules-based** (deterministic HTML/HTTP/encoding verification) or **interpretive** (heuristic AI-search guidance) — no opaque scores, no guaranteed rankings.

**Demo:** the studio workspace and template catalog are shown below; the live app is linked above.

### Local Setup & Verification

**Prerequisites:** Node.js `20.x` or `22.x` (recommended) and `npm`. No external API keys are required—everything runs out of the box with local browser storage (IndexedDB) and deterministic rule engines.

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (http://localhost:3000)
npm run dev

# 3. Optional: copy .env.example to .env.local for optional Google / Supabase / local Ollama overrides
cp .env.example .env.local

# 4. Run full production verification gates
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint + semantic design-token enforcement
npm test             # Vitest unit & integration test suite
npm run build        # Optimized Next.js production build
```

### Key Workspace Routes

| Route | Workflow |
| --- | --- |
| `/` | **Instant URL SEO & GEO Auditor** — Live SSRF-safe crawl, 580px/920px SERP pixel validation, H1–H6 hierarchy, JSON-LD & `/llms.txt` checks, filterable fix cards, and PDF/HTML/JSON export |
| `/tools/quick-audit` · `/tools/meta-tags` · `/tools/schema` · `/tools/text-counter` · `/tools/ai-readiness` | **Free Instant Tools** — Live HTML or pasted-DOM audit, SERP snippet builder, Schema JSON-LD builder, keyword density counter, and `robots.txt` / `llms.txt` AI-crawler analyzer |
| `/dashboard` · `/ingest` · `/reports` | **26-Deliverable Automation & Report Center** — Bulk CSV/XLSX/PDF ingest with deduplication, Pre-Export QA guardrails, and 1-click `.pptx`, `.xlsx`, `.docx`, and `.zip` deliverables |
| `/kickoff` · `/on-page` · `/technical` · `/off-page` · `/local` | **Specialized SEO Workbenches** — Discovery entity extraction, comp-set gap matrices, duplicate content Jaccard similarity, AS 6+ backlink cleaning, and exact-string NAP citation auditing |

### Sample Audit Report

See [`samples/sample-audit-report.md`](samples/sample-audit-report.md) for a full report generated against a public test page. Every finding includes its `basis` (`rules-based` vs. `interpretive`), evidence, why it matters, and a copy-pasteable `how to fix`.

### What SEO-Studio Checks (and What It Doesn't)

| Area | What SEO-Studio Checks | What It Does NOT Check |
| --- | --- | --- |
| Technical & On-Page SEO | Title, meta description, canonical URL, robots meta, heading hierarchy (H1–H6), image alt coverage, Open Graph / JSON-LD presence | Live Google SERP rankings, backlink authority, domain rating, server-log crawl budget |
| AI-Search / GEO Readiness | Clear lead summary structure, semantic landmarks (`<main>`, `<article>`), structured data (JSON-LD), entity clarity | Guaranteed citations in ChatGPT, Perplexity, or Google AI Overviews |
| Bangla & Multilingual | `html[lang]`, `hreflang` + `x-default`, UTF-8 vs. legacy Bijoy/ANSI encoding, Unicode NFC normalization, Bangla grapheme-aware snippet width (`Intl.Segmenter`) | Literary translation quality or idiomatic tone |

> **On scores:** SEO-Studio summarizes pass/fail counts to help you prioritize fixes. No tool can guarantee search rankings or AI citations, and findings are labelled `rules-based` vs. `interpretive`.

### Privacy & Data Handling

- **Local-first:** The studio runs offline with zero API keys; synthetic data is gated behind `ALLOW_SIMULATED_DATA` (off by default) and no fabricated rankings/citations are invented.
- **No private data committed:** Sample reports and test fixtures use synthetic HTML or `example.com`. Never commit private client URLs, analytics, or secrets; secrets belong in environment variables or the platform vault.
- **Optional durable storage:** Durable persistence is **optional** (`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`); without it nothing is persisted server-side. The bundled `src/core/auditRunner.ts` engine itself is stateless and stores nothing. See [`docs/SECURITY.md`](docs/SECURITY.md).

### Troubleshooting

- **403 Forbidden or 429 Too Many Requests (web app):** Some firewalls (e.g., Cloudflare) block automated server-side fetches. Audit the already-rendered page locally (the SEO-Studio Chrome Extension) instead of server-side fetching.
- **Client-side rendered (SPA) page shows missing H1 / meta tags:** Audit after the page finishes rendering; server-side fetch only inspects initial HTML. The bundled `src/core/auditRunner.ts` accepts pre-extracted rendered `html` / `visibleText` (e.g. from a Chrome Extension DOM) so it need not re-fetch the target.
- **Honest error states:** A failed fetch, blocked bot, timeout, or empty document returns an actionable error — never a misleading "passing" audit on incomplete data.

## Overview

SEO Studio is a production-oriented SEO & GEO platform for any vertical. It combines a Next.js operator workspace, a Manifest V3 Chrome extension, a measured audit engine, an offline strictly-typed `seo-studio:9b` AI stack, and a Python analysis layer — organized around six vertical packs, starting with Hotel &amp; Hospitality as Pack #1.

The core rule is simple: **measure, label, or leave blank.** Rankings, search volumes, AI citations, and competitor positions are never invented. When a data source is not connected, the product says so instead of showing a plausible-looking number.

| Studio workspace (v3.2.0) | Template library |
| --- | --- |
| ![Studio workspace](docs/assets/qa/home-1280-dark.png) | ![Template catalog](docs/assets/templates-catalog.jpg) |

## What it does

### Audit and diagnose

- Crawl a property, parse the rendered page, and produce an 11-dimension audit: technical health, crawlability, on-page SEO, headings, images, Search Console, keywords, schema, GEO readiness, algorithm impact, and a prioritized action plan.
- Parse real JSON-LD, canonical tags, heading hierarchy, metadata, and body content from the live page.
- Track provenance per report section: **measured**, **estimated**, or **unavailable**.

### Improve Generative Engine Optimization

- On-page GEO readiness derived from structured data, answer coverage, entity signals, and content depth.
- Schema-family checks for Hotel/LodgingBusiness, Restaurant, Spa, FAQPage, Organization, WebSite, and BreadcrumbList.
- VisibilitySuite import/export and CSV citation imports (`POST /api/visibility`) with provenance-typed GEO scoring (`src/core/visibility/score.ts`). Without observed provider answers, citation metrics stay explicitly `unavailable`.

### Bangla & Banglish SEO / GEO (WS2 & WS4)

| Capability | Implementation | Verification |
| --- | --- | --- |
| **Measured Bengali SERP pixel budget** | Grapheme-cluster widths generated from pinned `Noto Sans Bengali` (OFL-1.1 in `assets/fonts/`): `580px` desktop title at 20px, `920px` description at 14px across Next.js, `validators/serpOptimizer.ts`, and MV3 extension | `npm run widths:check` |
| **`banglish-normalizer` TS bridge & i18n audit** | Unicode NFC / ZWJ / ZWNJ / digit normalization and romanised Banglish canonicalization (`src/core/i18n-seo/banglish.ts`), BCP-47 `en` / `bn` / `bn-Latn` detection, mixed-script title checks, hreflang cluster validation, and opt-in language-tagged meta/JSON-LD builders | `tests/i18n-seo.test.ts`, `tests/bengali-widths.test.ts` |
| **Bangla AI visibility pipeline (`#113`)** | `python/geo_visibility/`, `/ai-visibility` (`POST /api/ai-visibility/run`, `GET /api/ai-visibility/metrics`), and `src/packs/bangladesh-hotels/` (`entities.yaml`, `queries.yaml`) measuring mention rate, first-mention share, citation share, and cross-script language gap across `en` / `bn` / `banglish` (N=3 runs per cell) | `pytest tests/python/test_geo_visibility.py` |
| **WS4 benchmark gate & Bangla eval split** | Licence-isolated public benchmark staging (`scripts/build-benchmark.ts`) excluding `commoncrawl` and client properties, plus the 30-case `bn` / `bn-Latn` eval split (`ml/eval/golden_v2/bn/`) | `npm run benchmark:check`, `npm run bn:golden:check` |

### Produce client deliverables

- Export the exact audit the operator is viewing as **HTML, PDF, CSV, or PPTX**.
- Generate executive memos, pitch decks, slide previews, and email drafts from supplied data only.
- No fabricated rankings, fees, revenue estimates, or citation scores in client templates.

### Operate and integrate

- Operator console with signed sessions, approval queues, and a fail-closed platform API.
- CMS connectors and reviewable self-healing patch plans for WordPress, Shopify, Webflow, and HTML.
- Chrome side panel for live page inspection, audit overlays, training capture, and OTA rule updates.
- Optional Supabase-backed durable storage; local-first by default.

### Design system

- The operator workspace is built on documented design tokens (`tailwind.config.ts`), Geist fonts, and a `src/components/ui/` primitive library.
- Navigation runs through an `AppShell` and Next.js route groups (`src/app/(app)/`, `src/app/(public)/`), with a property switcher and URL-driven views.
- Data-heavy screens use TanStack Table views and telemetry charts (`src/components/data/`).
- A `/dev/ui` gallery renders every primitive, and `npm run lint` / `npm test` guard the token and component contracts.

### Quality and security

- DNS-aware SSRF protection with redirect re-validation.
- Per-instance rate limits, CSRF origin checks, and security headers.
- Signed `cw_session` cookies; platform APIs return `401` without a valid session.
- Synthetic data is gated behind `ALLOW_SIMULATED_DATA` and **off by default**.
- CI runs typecheck, lint, `train:validate`, Vitest, the SEO linter and SEO/TypeScript test gates, `brain:eval`, and a production build; a second job runs Python ruff + pytest, and a secret scan runs on every push (`.github/workflows/ci.yml`).

## Architecture

```mermaid
flowchart LR
    EXT["Chrome MV3 Extension (Side Panel + Content Scripts)"] -->|Audit| APP["Next.js Operator Workspace (/api/full-audit, /api/platform/*)"]
    APP --> ENG["Rules & Crawler Engine (Measured SEO + GEO)"]
    APP --> EXP["Exporters (HTML, PDF, CSV, PPTX)"]
    APP --> CMS["CMS Connectors & Patch Plans (WP, Shopify, Webflow)"]
    APP <--> PY["Python FastAPI Bridge (api/server.py + python/)"]
```

![SEO Studio system architecture](docs/assets/system-architecture.svg)

```text
Browser (Chrome MV3)                 Next.js operator workspace
┌──────────────────────┐             ┌──────────────────────────────┐
│ Side panel + content │  audit      │ /api/full-audit              │
│ scripts              │ ──────────► │ /api/audit-report            │
│ training vault       │             │ /api/platform/*              │
└──────────────────────┘             └──────────────┬───────────────┘
                                                    │
                         ┌──────────────────────────┼──────────────────────────┐
                         ▼                          ▼                          ▼
                  rules/ + crawler          reporting writers          CMS / healing
                  measured audit            HTML PDF CSV PPTX          patch plans
                         │
                         ▼
                  python/ + api/  ·  analyzers, generators, batch tools
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full component and data-flow reference.

## Quick start

### Prerequisites

- **Node.js 20+**
- **Python 3.11+**
- **Chrome/Chromium** for the extension
- **Optional (self-hosted AI & integrations):** [Ollama](https://ollama.com) (for local `seo-studio:9b`), an OpenAI-compatible own-model endpoint (`ml/serve/server.py`), Docker Compose, Supabase, or operator-only Google Workspace / Search Console credentials (`ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS=true`).

### Run the web app

```bash
git clone https://github.com/nurunnobejisan/SEO-Studio.git
cd SEO-Studio

npm ci
cp .env.example .env.local     # optional — zero-env deterministic mode works out of the box
npm run dev                    # http://localhost:3000
```

The app starts with **zero API keys**. All rules, pixel budgets, deterministic drafting, hashing embeddings, and public deterministic audits (`/api/full-audit`) work offline without third-party credentials. The browser workspace tools (keyword research, domain overview, link graph, prompt coverage, local signals, saved keywords, and reports) run entirely on built-in native engines (`/api/keywords/discover`, `/api/native-analyze`, `/api/full-audit`) with browser-local project storage; Search Console data comes from official CSV exports imported locally. There is no BYOK key screen and no provider proxy — external SERP/backlink indexes are never fabricated.

### Run the offline AI model (`seo-studio:9b`) & local gateway

SEO Studio enforces a **100% self-hosted AI and strict egress contract** (`src/core/ai/models.ts`, `src/lib/security/egress.ts`, `src/lib/security/host-policy.ts`). Provider execution order is `custom-model -> deterministic`, with **no hosted LLM or hosted SEO API request paths** (legacy keys such as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `SEMRUSH_API_KEY` are ignored and blocked).

1. **Create the local Ollama model (`seo-studio:9b` from `qwen3.5:9b`):**

```bash
ollama create seo-studio:9b -f ml/serve/Modelfile.seo-studio
```

2. **Run strictly-typed offline inference (Python or TypeScript SDK/CLI):**

```bash
# Python SDK / CLI (Pydantic v2 + Ollama JSON Schema constraint; falls back offline)
python3 -m ml.offline_model info
python3 -m ml.offline_model run --task full --url https://example.com/hotel --brand "Example" --city "Dhaka"
python3 -m ml.offline_model run --task metadata_generation_bn --language bn --mode deterministic --url https://example.com/bn --title "হোটেল তথ্য"

# TypeScript SDK / CLI (Zod + gateOutput; also served at GET|POST /api/ai/offline-seo)
npm run seo:model -- --url https://example.com --title "Example Page" --mode deterministic
```

3. **Connect Next.js to your local gateway or Docker Compose stack (development):**

```bash
# Option A: Route Ollama through the checked-in stdlib gateway
SERVE_UPSTREAM=http://127.0.0.1:11434/v1 python3 -m ml.serve.server --allow-unverified

# Option B: Gateway + embeddings + llama.cpp via Docker Compose
docker compose --profile local-model up -d
```

Then set `AI_MODE=self`, `CUSTOM_MODEL_ENDPOINT=http://localhost:8000/v1/chat/completions`, and `CUSTOM_MODEL_ID=seo-studio-unified` (or your `ready` registry model id) in `.env.local`. Loopback endpoints are permitted only when `NODE_ENV !== "production"` and matching the server-env `CUSTOM_MODEL_ENDPOINT`; production deployments require a TLS hostname passing SSRF/DNS validation. See [`docs/SELF_HOSTED_AI.md`](docs/SELF_HOSTED_AI.md).

### Run the Python tools

```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest tests/python -q
```

### Build and load the extension

```bash
npm install --prefix chrome-extension
npm run build:extension
```

Then open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `chrome-extension/dist`.

The same build also produces `public/seo-studio.zip` for release uploads.

### Production build

```bash
npm run build
npm start
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Production Next.js build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint via Next.js |
| `npm test` | Vitest unit and integration suites |
| `npm run lint:seo` | 10-gate SEO integrity linter |
| `npm run test:seo` | SEO engine tests |
| `npm run test:ts` | TypeScript integration tests |
| `npm run train:validate` | Validate training datasets, golden sets, BN eval candidates, and dataset cards |
| `npm run widths:check` | Verify measured `Noto Sans Bengali` SERP pixel-width tables |
| `npm run benchmark:check` | Verify WS4 licence-isolated benchmark staging manifest |
| `npm run seo:model` | Run the offline strictly-typed `seo-studio:9b` / deterministic TypeScript CLI |
| `npm run seo:model:check` | Smoke-check deterministic offline SEO model output |
| `pytest tests/python -q` | Python analyzer, generator, and offline model tests |
| `npm run build:extension` | Build, verify, and package the Chrome extension |
| `npm run export:schemas` | Mirror the canonical `schemas/*.json` contracts into `shared/schemas/` for the Python engine |

## Configuration

Copy [`.env.example`](.env.example) to `.env.local` and set only what you need. With no `.env.local`, the app runs in deterministic offline mode.

| Variable | Required | Purpose |
| --- | --- | --- |
| `AI_MODE` | Optional (`self` default) | `self` routes `custom-model -> deterministic`; `deterministic` disables model calls entirely |
| `CUSTOM_MODEL_ENDPOINT` | Optional | Server-env OpenAI-compatible own-model URL (e.g. `ml/serve/server.py` gateway); SSRF-guarded |
| `CUSTOM_MODEL_ID` | Optional (`seo-studio-unified`) | Model id sent to your gateway (`seo-studio:9b` via Ollama or a `ready` registry adapter) |
| `CUSTOM_MODEL_API_KEY` | Optional | Bearer token sent to `CUSTOM_MODEL_ENDPOINT` (`SERVE_API_KEY` on `ml/serve/server.py`) |
| `AI_ADAPTER_MODE` | Optional (`on` when endpoint set) | Rollout control: `off \| shadow \| canary \| on` |
| `EMBEDDINGS_ENDPOINT` | Optional | Self-hosted `ml/serve/embed_server.py` `/embed` URL (unset uses offline FNV-1a hashing) |
| `PUBLIC_AUDIT_MODE` | Optional (`on` default) | Enables rate-limited deterministic `/api/full-audit` & `/api/tasks/site-crawl/run` without login |
| `PLATFORM_OPERATOR_TOKEN` | Production `/platform` | Bootstrap operator sign-in token (32+ chars) |
| `PLATFORM_SESSION_SECRET` | Production `/platform` | HMAC key for signed `cw_session` cookies (32+ chars) |
| `CMS_VAULT_KEY` | CMS vault | Encryption key for stored CMS credentials |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Optional | Durable platform storage |
| `ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS` / `GOOGLE_SERVICE_ACCOUNT_B64` | Optional (operator-only) | Explicit opt-in + credentials for Search Console, Drive, and Docs |
| `ALLOW_SIMULATED_DATA` | Never in production | Enables synthetic demo data for local tests only |

> **Zero hosted LLM/SEO egress:** `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `PERPLEXITY_API_KEY`, and `SEMRUSH_API_KEY` are **not** request paths and are ignored (`src/lib/security/host-policy.ts`). Upload Semrush/GSC/citation exports as CSV/XLSX/JSON files instead.

Secrets belong in environment variables or the platform vault — never in the repository.

## Repository map

```text
.
├── src/
│   ├── app/                  Next.js App Router pages and API routes
│   ├── components/           Studio, audit, reporting, and platform UI
│   ├── core/                 Audit engine, i18n/Banglish, offline AI, security
│   ├── lib/                  Platform session, egress guard, rate limits
│   ├── rules/                Measured HTML audit rules
│   └── tasks/                Task modules and generators
├── platform/                 Operator console domain layer
├── ai/                       Provider routing and AI helpers
├── cms/                      CMS connectors and credential vault
├── healing/                  Reviewable self-healing patch plans
├── chrome-extension/         Manifest V3 extension source and build
├── python/                   Analyzers, Bangla GEO visibility, batch tools
├── ml/                       Offline seo-studio:9b SDK, serve gateway, eval/SFT
├── benchmark/                WS4 licence-isolated benchmark staging
├── api/                      Python HTTP bridge and Pydantic models
├── schemas/                  Zod schema sources
├── shared/schemas/           Generated JSON Schema mirror for Python (from schemas/)
├── rules/                    Standalone audit rule engine
├── tests/                    Vitest, node:test, pytest, e2e, fixtures
├── docs/                     Architecture, self-hosted AI, Bangla GEO, roadmap
└── scripts/                  Build, export, benchmark, and release automation
```

The canonical placement rules live in [`docs/PROJECT_STRUCTURE.md`](docs/PROJECT_STRUCTURE.md).

## Documentation

| Document | Description |
| --- | --- |
| [Documentation index](docs/README.md) | Start here for the full docs map |
| [Self-hosted AI & `seo-studio:9b`](docs/SELF_HOSTED_AI.md) | Own-model runtime, Ollama `seo-studio:9b`, gateway, Docker Compose, and egress contract |
| [International SEO (Bangla / Banglish)](docs/INTERNATIONAL_SEO.md) | `en` / `bn` / `bn-Latn` detection, measured Bengali pixel budgets, and hreflang validation |
| [AI visibility methodology](docs/ai-visibility-methodology.md) | Bangla, English, and Banglish AI-answer mention/citation measurement |
| [Benchmark staging (WS4)](benchmark/README.md) | Licence-isolated public benchmark gate and verification |
| [Architecture](docs/ARCHITECTURE.md) | System topology, extension, platform, and data contracts |
| [Technical specification](docs/SPEC.md) | Detailed behavior and interfaces |
| [Testing](docs/TESTING.md) | Test suites, husky hooks, and local CI reproduction |
| [API reference](docs/API_REFERENCE.md) | Every HTTP route, auth mechanisms, and error shape |
| [Vertical packs](docs/PACKS.md) | How to author a custom vertical pack |
| [Security](docs/SECURITY.md) | Auth, SSRF, rate limits, local bridges, data integrity |
| [Platform runtime](docs/PLATFORM_RUNTIME.md) | Operator console, durable storage, approvals |
| [Reporting](docs/REPORTING.md) | HTML/PDF/CSV/PPTX export behavior and provenance |
| [Universal mode](docs/UNIVERSAL_MODE.md) | Non-hospitality sites and CMS-agnostic audits |
| [CMS integrations](docs/CMS_INTEGRATIONS.md) | WordPress, Shopify, Webflow, and HTML adapters |
| [Self-healing pipeline](docs/SELF_HEALING_PIPELINE.md) | Patch generation, review, and application |
| [AI SEO brain](docs/AI_SEO_BRAIN.md) | Agents, tools, and routing |
| [SEO expert guide](docs/SEO_EXPERT_GUIDE.md) | Operator workflow |
| [Repository audit](docs/REPOSITORY_AUDIT.md) | Findings, remediation status, and known limitations |
| [Daily Session](docs/DAILY_SESSION.md) | Learn · Build · Community routine, agents, and GitHub permissions |
| [Roadmap](docs/ROADMAP_UNIVERSAL_AUDIT_AND_CMS_AUTOFIX.md) | Phases and remaining work |
| [Changelog](CHANGELOG.md) | Release history |

## Deployment

- **Web app:** Vercel production at [seo-studio-one.vercel.app](https://seo-studio-one.vercel.app).
- **CI:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request.
- **Extension releases:** [`.github/workflows/auto-release.yml`](.github/workflows/auto-release.yml) builds and attaches `seo-studio.zip` when the manifest version changes.
- **Updates:** `updates.xml` and the packaged ZIP are served from `public/`.

## Ecosystem

Part of the [`nurunnobejisan`](https://github.com/nurunnobejisan/nurunnobejisan) Search + AI ecosystem:

- [`seo-studio-wp`](https://github.com/nurunnobejisan/seo-studio-wp) — Companion WordPress plugin (`llms.txt`, JSON-LD, AI crawler policy, Bangla slugs)
- [`seo-visibility-report`](https://github.com/nurunnobejisan/seo-visibility-report) — Standalone Python crawl & performance pipeline for SEO visibility reports
- [`banglish-normalizer`](https://github.com/nurunnobejisan/banglish-normalizer) — Detection, transliteration, and normalization for Bangla & Banglish search queries
- [`BanglaTau`](https://github.com/nurunnobejisan/BanglaTau) — Executable tool-calling benchmark for Bangla/Banglish agents

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before opening a pull request.

## Security

Do not report vulnerabilities in public issues. See [`docs/SECURITY.md`](docs/SECURITY.md) for the private reporting process and supported versions.

## License

[MIT](LICENSE) © Nurunnobe Jisan.
