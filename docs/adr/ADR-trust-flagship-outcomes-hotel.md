# ADR: Trust, Flagship Flow, Outcomes & Hotel Vertical Depth (W0–W3)

- **Status:** Decisions #2–#6 Approved; **Blocked on Base Branch Merge (#92 vs #93)** before `w0-trust` rebase & coding
- **Date:** 2026-11-29
- **Author:** Antigravity
- **Target Branch Sequence:** `w0-trust` -> `w1-flagship` -> `w2-outcomes` -> `w3-hotel-depth` (1 PR per workstream, sequential after green CI)
- **Related ADR:** PR #92 (`origin/v4/0-roadmap-adr`: `docs/adr/ADR-v4-00-roadmap.md` covering WS1–WS4 operator loop & ML roadmap)

---

## 0. Verified Repository & Production Baseline (Discrepancies Found)

Before writing code, we verified both `origin/main` and live production (`https://seo-studio-one.vercel.app`, inspected via headless browser on `2026-11-29`). Several baseline assumptions in the kickoff brief differ from the live state:

1. **Missing `fix/repo-health` branch:** `origin/fix/repo-health` does **not** exist on GitHub. `origin/main` is still at `1084211` (PR #83). Instead, PR #93 (`fix/ai-status-and-free-tools`, open) currently holds the AI status fixes, `activeRulesCount`, `await` on `listTrainingRules`, `/api/version`, hermetic audit/DNS updates, and `trained-properties.json` cleanup (`311 -> 294`). PR #92 (`v4/0-roadmap-adr`, open) holds `ADR-v4-00-roadmap.md`.
   - **Plan:** Wait for owner guidance or merge PR #93 first, then rebase `w0-trust` cleanly onto updated `main`.
2. **Live production build drift (`https://seo-studio-one.vercel.app`):**
   - Production is now serving the Phase 4 AppShell build (matching `main` ~`1084211`), **not** the legacy pre-`f09518a` `PropertyDashboard.tsx` build. Phrases such as `"Checking…"`, `"Online AI Engine"`, `"Train AI"`, and `"20 specialized SEO agents"` are **no longer rendered** on the visited live UI routes.
   - However, PR #93 routes (`/tools`, `/tools/meta-tags`) return **404** on live production, there is **no commit SHA** anywhere in the UI/meta tags, the sidebar displays **`Training rules 0 active`** (unauthenticated bug), `/platform` displays **`offline`** + `"Health endpoint unreachable."` / `"Outcome log unreachable."`, `/keywords` displays static client metrics (`SpringHill Suites Panama City Beach`) with a hardcoded minimum score floor of `88`, and `/keywords/matrix` says **`132 trained client properties`** right above **`Portfolio Quick-Pick (311 of 311 properties)`**.
3. **Actual dataset leaks beyond `src/data/trained-properties.json`:**
   - `src/data/trained-properties.json` on `main` (`1084211`) contains **311** entries (not 308).
   - `src/config/properties.json` (162 entries, currently unimported on `main`) also contains real client names, `managementGroup`, `seoAssignee` names, and private Google Slides deck URLs (`slidesUrl`, `backlinkSlidesUrl`).
   - `src/data/trained-keyword-matrices.ts` (`TRAINED_KEYWORD_DELIVERABLES`) contains real client property names/metrics (`SpringHill Suites Panama City Beach`, `OTO Development`) and is directly imported into client JS by `src/components/pages/KeywordsPageClient.tsx`.

---

## 1. Cross-Cutting Non-Negotiable Architecture Rules

Every change across `w0-trust`, `w1-flagship`, `w2-outcomes`, and `w3-hotel-depth` must satisfy all five invariants:

1. **Grounding & Provenance:** Reuse `OutcomeProvenance` from `src/core/outcomes/types.ts` (`"measured" | "estimated" | "unavailable"`), accompanied by `provenanceFormula?: string` so UI badges render `"estimated (formula shown)"` without breaking existing TypeScript consumers.
   - Never invent hotel facts, prices, rankings, search volumes, traffic, citations, or case-study numbers.
   - Any `"estimated"` figure (e.g., Difference-in-Differences `KindEffect`, formula-based fix cost `hours * rate`, CTR benchmark threshold, seasonality index) must expose the explicit formula and assumptions in the payload and UI.
2. **Multi-Tenancy & Isolation:**
   - Every new persisted Supabase table and updated workflow table includes `tenant_id text not null` + `property_id uuid` (foreign-keyed to `public.properties(id)` where row is property-scoped).
   - Every server read/write helper filters on **both** `tenant_id` and `property_id`.
   - Enable Postgres RLS (`alter table ... enable row level security`) plus explicit tenant-scoped policies (`coalesce(auth.jwt() ->> 'tenant_id', current_setting('app.current_tenant_id', true))`) rather than leaving empty RLS tables dependent solely on `SUPABASE_SERVICE_ROLE_KEY`.
   - Cross-tenant negative tests prove Tenant A cannot read or mutate Tenant B rows via API routes or storage helpers.
3. **Serverless Safety (Vercel):**
   - No `fs` writes for durable production state; `SEO_STUDIO_DATA_DIR` / `os.tmpdir()` JSONL remains a local-dev/test fallback only when Supabase is unconfigured.
   - No shared process-memory `Map` caches treated as durable multi-request state (`memoryCrawlRuns`, `CRAWL_CACHE` in `src/app/api/crawl-property/route.ts`).
   - All DB/remote writes `await`ed inside `try/catch`; multi-page crawls and batch measurements execute as chunked, DB-persisted resumable jobs (`<= 20s` per batch).
4. **Free-First Adapters:**
   - Paid external providers (`SerpProvider`, optional paid LLMs, DataForSEO, SerpApi) sit behind TypeScript adapter interfaces, default to disabled in `.env.example`, and degrade to `"unavailable"` with an explicit UI explanation without breaking free features.
5. **Copy Discipline & Verification Gates:**
   - Every PR must pass:
     `npm run typecheck && npm run lint && npm test && npm run lint:seo && npm run test:seo && npm run train:validate && python3 scripts/find-orphans.py && pytest tests/python -q && npm run build`

---

## 2. Workstream W0 — Trust (Claims vs Reality, Deploy, Client Privacy)

**Branch:** `w0-trust` -> PR #1

### 2.1 What Already Exists
- **AI Status & Provider Chain:** `src/core/claude.ts` (`getActiveAiProviderLabel`, provider fallback Anthropic -> Gemini -> Groq -> OpenRouter -> opt-in Pollinations), `src/core/ai/adapter-mode.ts` (`AI_ADAPTER_MODE`, defaults `"off"`), `src/core/ai/custom-model.ts` (`isCustomModelConfigured`, `isRegistryModelSelectable`), `data/models/model_registry.json` (`activeModelId: null`, all entries `"status": "retired"`, `"measured": false`).
- **Footer & Workspace Shell:** `src/components/shell/WorkspaceContext.tsx`, `src/components/shell/AppShell.tsx`, `src/components/SiteFooter.tsx`, `src/app/(public)/layout.tsx`.
- **Hotel Schema Rules & Compliance:** `src/packs/hotel/schema-rules.ts` (`HOTEL_SCHEMA_RULES` for `Hotel`, `Offer`, `FAQPage`, `BreadcrumbList`, `AggregateRating`), `rules/hotel/index.ts`, `rules/universal/schema-context.ts`, `src/packs/hotel/templates.ts`.
- **Public Pages & Docs Containing Claims:** `README.md`, `public/llms.txt`, `public/llms-full.txt`, `public/system-architecture.svg`, `src/app/(public)/extension/page.tsx`, `src/app/(public)/templates/page.tsx`, `src/app/(public)/architecture/page.tsx`, `src/components/ArchitectureContent.tsx`, `src/app/(public)/strategy-matrix/page.tsx`, `src/components/StrategyMatrixContent.tsx`, `src/components/SetupStep.tsx`, `src/components/pages/KeywordsPageClient.tsx`, `src/components/pages/GeoOverviewClient.tsx`, `docs/ATTRIBUTION.md`, `docs/audit/FEATURE-STATUS.md`.
- **Property Data & Migrations:** `src/data/trained-properties.json` (311 entries), `src/config/properties.json` (162 entries), `src/data/trained-keyword-matrices.ts`, `src/app/api/properties/search/route.ts`, `src/core/property.ts`, `supabase/migrations/0001_init.sql`, `0005_enterprise_clients.sql`.
- **CI Workflows:** `.github/workflows/ci.yml`, `.github/workflows/auto-release.yml`, `.github/workflows/auto-sync.yml` (writes `public/build-info.json` via bot commits).

### 2.2 Gaps Identified
- **W0.1 Feature-Status Registry & Health Gating:** No `src/config/feature-status.ts` exists. Capabilities such as `"fine-tuned model"`, `"Labs"`, `"GBP audit"`, and `"SERP rank"` have no single runtime registry gating `"live" | "beta" | "coming_soon" | "labs"` badges.
- **W0.1 Claims vs Code Reality:** Several unverified numeric/capability claims appear in code and docs (full audit table in Section 2.6). Notably:
  - `src/components/SetupStep.tsx:82` claims `"132 trained client properties"` while `/keywords/matrix` renders `311`.
  - `src/components/pages/KeywordsPageClient.tsx:95` floors `strategyScore` to `Math.max(88, ...)` on hardcoded client fixtures.
  - `docs/audit/FEATURE-STATUS.md` claims `"13-Agent AI Swarm Roster"` (`src/core/agents/agent-registry.ts`) and `"Unified 26-Step Pipeline"` (`src/core/workflow/pipeline-orchestrator.ts`) — neither file exists.
  - `docs/ATTRIBUTION.md:46` cites `src/ai/prompts/agents/` (`20 specialized SEO system prompt profiles`); the actual markdown files live under `src/core/claude-seo/agents/` (20 `.md` guides for Claude CLI workflows, not live web-app agents).
- **W0.1 Hotel Schema Rationales vs Google Search Central:**
  - `HOTEL_SCHEMA_RULES` in `src/packs/hotel/schema-rules.ts` (`Hotel`, `Offer`, `FAQPage`, `BreadcrumbList`, `AggregateRating`) need alignment with Google Search Central documentation (detailed in Section 2.7).
- **W0.2 Deploy Pipeline & Version Drift:** `GET /api/version` is not on `main` (and PR #93's draft lacks `ref` + `.github/workflows/deploy-check.yml`). `PRODUCTION_URL` polling workflow does not exist.
- **W0.3 Client-List Privacy:** `trained-properties.json`, `src/config/properties.json`, and `trained-keyword-matrices.ts` expose real agency client lists in a public repo and unauthenticated API/bundles (`SetupStep.tsx` directly imports `@/data/trained-properties.json`; `/api/properties/search` serves all 311 records without auth; `KeywordsPageClient.tsx` bundles `TRAINED_KEYWORD_DELIVERABLES`). `supabase/migrations/0001_init.sql` enforces global `unique (name, city, state)` without `tenant_id` and has zero RLS policies.

### 2.3 Data Model & API Contracts

#### Feature-Status Registry (`src/config/feature-status.ts`)
```ts
export type FeatureLifecycleStatus = "live" | "beta" | "coming_soon" | "labs";

export interface FeatureStatusDefinition {
  id: string;
  label: string;
  description: string;
  status: FeatureLifecycleStatus;
  href?: string;
  /** Optional runtime gate; "live" degrades to "coming_soon" or "beta" if false. */
  healthCheck?: () => Promise<boolean>;
  unavailableBadgeLabel?: string;
}
```
Exposed via `GET /api/feature-status` (evaluates server health checks such as `isClaudeConfigured()`, `isGoogleConfigured()`, `AI_ADAPTER_MODE + model_registry.activeModelId`, `SERP_PROVIDER`, `SUPABASE_URL`, plus `/api/ai-training` state) and consumed by `AppShell`, `Labs`, and `FeatureBadge`.

#### Version Endpoint (`src/app/api/version/route.ts`)
```ts
// GET /api/version -> HTTP 200, Cache-Control: no-store
{
  commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
  ref: process.env.VERCEL_GIT_COMMIT_REF ?? process.env.GITHUB_REF_NAME ?? "local",
  builtAt: string // build-time constant stamped cleanly or server boot ISO
}
```
`.github/workflows/deploy-check.yml` triggers on `push` to `main`, waits/polls `${{ vars.PRODUCTION_URL }}/api/version` every 20s for up to 10 minutes, and fails if `.commit !== github.sha` (failing loudly when `PRODUCTION_URL` is unset on `nurunnobejisan/seo-studio` so deployment drift cannot pass silently).

#### Tenant-Scoped Properties Migration (`supabase/migrations/0006_tenant_properties_and_rls.sql`)
- Alter `public.properties` (and `public.clients`):
  - Add `tenant_id text not null default 'default'`.
  - Add `property_type text`, `category text`, `project_type text`, `status text`, `management_group text`, `platforms jsonb not null default '[]'::jsonb`, `is_demo boolean not null default false`.
  - Drop global `unique (name, city, state)` constraint; add `unique (tenant_id, name, city, state)` and index `(tenant_id, id)`.
  - Add RLS policies scoped via `tenant_id = coalesce(auth.jwt() ->> 'tenant_id', current_setting('app.current_tenant_id', true))`.
- Unauthenticated visitors calling `/api/properties/search` (and `SetupStep.tsx` / `PropertySwitcher.tsx`) receive only the **4 fictional hotels** in `src/data/demo-properties.json` (e.g., *Harborview Crest Hotel*, *Pinecone Lodge & Spa*, *Meridian Suites Downtown*, *Canyon Rim Resort* — fictional `.example` domains).
- Authenticated principals (`isAuthenticatedPrincipal(principal)`) query Supabase `properties` filtered strictly by `tenant_id = principal.organizationId ?? "default"`.
- One-off idempotent CLI importer `scripts/import-properties.ts` (reads local JSON/CSV file path passed via `--file` and `--tenant-id`, never bundled by Next.js) imports client records into Supabase.
- Sanitize or remove `src/config/properties.json` and replace `TRAINED_KEYWORD_DELIVERABLES` in `src/data/trained-keyword-matrices.ts` with fictional demo deliverables on public routes.
- **Destructive History Cleanup (NOT run automatically):** Prepare exact `git filter-repo` + `git push --force-with-lease` commands in the W0 PR description for `src/data/trained-properties.json`, `src/config/properties.json`, and `src/data/trained-keyword-matrices.ts` for owner execution.

### 2.4 Free vs Paid Data Sources (W0)
| Capability | Source | Cost | Env Vars / Notes |
|---|---|---|---|
| Feature registry & health checks | App runtime / env checks | Free | Reads `AI_ADAPTER_MODE`, `model_registry.json`, Supabase/AI provider readiness |
| Deploy verification | Vercel `/api/version` + GitHub Actions | Free | Uses `VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_COMMIT_REF`, repo var `PRODUCTION_URL` |
| Private property catalog | Supabase PostgreSQL (`properties`) | Free tier / existing | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; falls back to `src/data/demo-properties.json` when unauthenticated or unconfigured |
| Schema rationale verification | Google Search Central Docs | Free | Reference URLs cited directly in code comments |

### 2.5 Acceptance Tests (W0)
1. `tests/feature-status.test.ts`: AI engine shows `"live"` only when provider configured & healthy; `"fine-tuned model"` never reports `"live"` while `AI_ADAPTER_MODE="off"` or `activeModelId === null`.
2. `tests/claims-audit.test.ts`: Asserts public copy (`src/app/(public)/**`, `README.md`, `public/llms*.txt`, `SetupStep.tsx`) contains no unverified claims (`"132 trained"`, `"20 agents"`, `"100% green assessment"`).
3. `tests/version-route.test.ts`: Validates `GET /api/version` returns `{ commit, ref, builtAt }` with `Cache-Control: no-store`.
4. `tests/properties-privacy.test.ts`:
   - Unauthenticated `GET /api/properties/search` returns only `src/data/demo-properties.json` fictional hotels and never leaks real client names.
   - Authenticated Tenant A cannot query Tenant B's `properties` rows.
   - Next.js client bundle / AST check confirms `SetupStep.tsx` and `KeywordsPageClient.tsx` do not statically import real client JSON files.
5. `tests/hotel-schema-rules.test.ts`: Asserts Google Search Central doc comment URLs and accurate entity/rich-result rationales in `src/packs/hotel/schema-rules.ts`.

### 2.6 Verified Claims Audit Table (Preview for W0.1 Copy Fixes)

| Claim | Location | True in code? | Evidence file | Planned W0.1 Action |
|---|---|---|---|---|
| `"311 trained clients"` / `"Portfolio Quick-Pick (311 of 311)"` / `"132 trained client properties"` | Live `/keywords/matrix`, `src/components/SetupStep.tsx:82`, `src/components/PropertySwitcher.tsx` | **False / Leaked** (311 raw entries in repo, contradicts "132", `"trained"` overstates static picker, and leaks private clients) | `src/data/trained-properties.json`, `src/components/SetupStep.tsx:82` | **Remove & migrate**: replace public dataset with 4 fictional demo hotels + Supabase tenant catalog; change UI label to `"Select property (demo or workspace catalog)"`. |
| `"20 agents"` / `"20 specialized SEO system prompt profiles"` / `"13-Agent AI Swarm Roster"` | `docs/ATTRIBUTION.md:46`, `docs/audit/FEATURE-STATUS.md:39-55` (absent from live UI) | **False** (`src/core/agents/agent-registry.ts` and `src/ai/prompts/agents/` do not exist; `src/core/claude-seo/agents/` holds 20 static `.md` prompt files) | `src/core/claude-seo/agents/`, `src/core/claude-seo/agents/seo-maps.md` | **Remove / Qualify**: remove false `"13-Agent"` / `"Unified 26-Step Pipeline"` claims in `docs/audit/*`; fix path in `docs/ATTRIBUTION.md` to clarify `"20 markdown specialist guides for Claude CLI"`. |
| `"fine-tuned inference"` / `"LoRA / SFT"` / `"Vertex AI"` / `"SFT Fine-Tuning Pipeline"` | `src/components/ArchitectureContent.tsx:37,79`, `public/system-architecture.svg:102,441`, live `/architecture` | **Partially true (off/retired in prod)** (`AI_ADAPTER_MODE=off`, `activeModelId: null`, models `"retired"`, `"measured": false`) | `src/core/ai/adapter-mode.ts`, `data/models/model_registry.json`, `ml/serve/server.py` | **Qualify & badge `"Coming soon"`/`"Labs"`**: clearly state Python QLoRA training/serving code exists in `ml/` for self-hosted opt-in, disabled by default (`AI_ADAPTER_MODE=off`). |
| `"run live 100-point audits on any client URL"` | `src/app/(public)/extension/page.tsx:27`, live `/extension` | **Partially true** (`audit-runner.ts` produces a `0–100` weighted heuristic score across core categories, weighted dynamically; Chrome extension runs local DOM checks) | `src/core/full-audit/audit-runner.ts:547-579`, `chrome-extension/` | **Qualify**: reword to `"live weighted SEO/GEO diagnostic score (0–100 scale) on public URLs"` rather than `"100-point"` audit. |
| `"11-dimension audit"` | `README.md:49`, `src/lib/audit-view-model.ts:10-22`, live `/audit/issues` | **Partially true** (UI maps single-page/action items into 11 category buckets, while Speed/CrUX & several links require external API/multi-page crawl) | `src/lib/audit-view-model.ts:10-22`, `src/core/full-audit/audit-runner.ts` | **Qualify**: describe as `"11 audit diagnostic categories (on-page & technical measured from HTTP/HTML; speed/GSC/AI citations shown only when connected)"`. |
| `"78-formula"` / `"78-Keyword strategy matrix"` / `"78 query formulas"` | `public/llms.txt:11`, `public/llms-full.txt:13`, `src/app/(public)/strategy-matrix/page.tsx`, `src/components/StrategyMatrixContent.tsx:250`, live `/strategy-matrix` | **True (as static templates)** (All 6 packs hold 78 keyword formula rows across 6 categories with `"illustrative"` planning bands and explicit disclaimer banner) | `src/packs/hotel/keywords.json`, `src/packs/*/keywords.json`, `src/components/StrategyMatrixContent.tsx:260-269` | **Keep & qualify on public summary**: retain `"78 keyword templates / formulas (illustrative planning bands, not live search volume)"`. |
| `"100% green assessment in Google PageSpeed Insights"` & `"100% data cleanliness"` | `src/packs/hotel/templates.ts:97`, `public/llms-full.txt:26`, live `/templates` | **False / Hyperbolic** (unverifiable promise in template educational copy) | `src/packs/hotel/templates.ts:97,292+`, `public/llms-full.txt:26` | **Remove hyperbole**: rewrite to target `"Good" Core Web Vitals thresholds (LCP <= 2.5s, INP <= 200ms, CLS <= 0.1)`. |
| Hardcoded `Strategy score` `>= 88` & client sample metrics on `/keywords` | `src/components/pages/KeywordsPageClient.tsx:25-96`, live `/keywords` | **False** (defaults to `SpringHill Suites Panama City Beach` and clamps `Math.max(88, ...)` regardless of inputs) | `src/components/pages/KeywordsPageClient.tsx:25-96`, `src/data/trained-keyword-matrices.ts` | **Remove floor & client sample**: move to fictional demo deliverable, compute score strictly from formula without arbitrary `88` floor, label `"Demo fixture"`. |
| `"Populates the 10-slide Google Slides Baseline..."` | Live `/reports/slides`, `src/components/SeoBaselineModal.tsx` | **Partially true (requires Google SA + Template ID)** | `src/components/SeoBaselineModal.tsx`, `src/core/google.ts` | **Qualify & badge `"Beta"`**: clarify Google Service Account & Slide template env vars are required; otherwise previews structured JSON offline. |
| `"Schema: HowTo"` on template pages | `src/packs/hotel/templates.ts:50,122`, `public/llms-full.txt:88` | **Stale** (Google deprecated HowTo rich results on desktop/mobile in Sept 2023) | `src/packs/hotel/templates.ts` | **Rewrite**: replace `HowTo` recommendation with `Article` / semantic entity structure and note rich result deprecation. |

### 2.7 Google Search Central Verification for `src/packs/hotel/schema-rules.ts`

Checked against Google Search Central structured data docs (`developers.google.com/search/docs/appearance/structured-data/*`):

| Rule in `schema-rules.ts` | Current Rationale in Code | Search Central Reality (Verified 2026-11-29) | Planned W0.1 Fix + Doc URL Comment |
|---|---|---|---|
| `Hotel` (`required: name, address, telephone, url`) | `"Hotel rich results require name, address and telephone; missing any of them drops the listing from hotel carousels."` | 1) No universal standalone "Hotel carousel rich result" exists for single-property sites; Google **Carousels (Beta)** applies only to aggregator summary pages (`ItemList` + `Hotel`/`VacationRental`/`LocalBusiness`) in EEA, Türkiye, South Africa. 2) Under `LocalBusiness`, `name` and `address` are **required** and `telephone` is **recommended**; markup informs LocalBusiness/Hotel **entity understanding** and Knowledge Panel/local eligibility, not guaranteed carousels. | Rewrite rationale: entity understanding for `Hotel` / `LodgingBusiness` (`name` & `address` required by Google LocalBusiness guidelines; `telephone` strongly recommended for NAP corroboration; carousel beta applies only to eligible regional aggregator `ItemList` summary pages). Cite `https://developers.google.com/search/docs/appearance/structured-data/local-business` and `https://developers.google.com/search/docs/appearance/structured-data/carousels-beta`. |
| `Offer` (`required: priceCurrency, price, url, itemOffered`) | `"A standalone Offer is rejected by validators — attach itemOffered to a parent entity (Hotel/LodgingBusiness/Product)..."` | Valid general schema principle for Merchant/Product snippets (`Product` requires nested `offers`); note `Product` snippets are separate from `LocalBusiness`. Also avoid pricing room nights as `Product` unless compliant with Google's Lodging/Hotel Center policies. | Clarify that `Offer` must nest under a parent entity (`Hotel` / `Service` / `Product`) via `offers` or `itemOffered` so validators associate pricing with an item. Cite `https://developers.google.com/search/docs/appearance/structured-data/product`. |
| `FAQPage` (`required: mainEntity`) | `"FAQPage without Question/mainEntity pairs cannot be cited in AI answers..."` | Google restricted `FAQPage` rich results to gov/health sites in Aug 2023 and retired `FAQPage` rich-result dropdowns globally by May 2026. Leaving valid Q&A aids **machine readability / entity clarity**, not Google SERP accordion rich snippets. | Qualify rationale: "`FAQPage` no longer generates Google Search accordion rich results, but well-structured `Question`/`Answer` pairs keep policies explicit for crawlers and AI answer engines; never ship an empty `mainEntity`." Cite `https://developers.google.com/search/docs/appearance/structured-data/faqpage`. |
| `BreadcrumbList` (`required: itemListElement`) | `"Breadcrumbs replace the raw URL as the display path in results..."` | Accurate: Google displays breadcrumb hierarchy paths using sequential `position` (`1..N`) matching visible navigation. | Keep & cite `https://developers.google.com/search/docs/appearance/structured-data/breadcrumb`. |
| `AggregateRating` (`required: ratingValue, reviewCount`) | `"Publish AggregateRating only when genuine review data exists..."` | Accurate baseline, **plus critical missing hotel rule**: Google prohibits **self-serving reviews** on `LocalBusiness` and `Organization` — first-party testimonials/widgets on a hotel's own domain are **ineligible** for Google Review Snippet stars. | Update rationale to explicitly warn about Google's **self-serving review restriction** for `LocalBusiness`/`Hotel` own-site markup alongside genuine-review requirement. Cite `https://developers.google.com/search/docs/appearance/structured-data/review-snippet`. |

---

## 3. Workstream W1 — Flagship Flow (URL -> Audit -> Priced Fix List -> Client-Ready Deck/Memo < 10 min)

**Branch:** `w1-flagship` (branched after `w0-trust` merges)

### 3.1 What Already Exists
- **Entry & Property Metadata:** `src/components/pages/DashboardPageClient.tsx` (URL add form & command palette trigger), `src/app/api/property-autofill/route.ts` (meta/OG/LD-JSON metadata extractor).
- **Crawl Infrastructure:** `src/app/api/crawl-property/route.ts` (in-memory single-call cache), `src/app/api/tasks/site-crawl/run/route.ts` + `src/tasks/site-crawl/index.ts` (`processCrawlBatch` with `BATCH_TIME_BUDGET_MS = 20_000`), `src/core/crawler/storage.ts` (`createCrawlRun`, `updateCrawlRunProgress`, `upsertCrawlPages`), `supabase/migrations/0003_site_crawl.sql` (`crawl_runs`, `crawl_pages`).
- **Audit Engine:** `src/core/full-audit/audit-runner.ts` (`runFullWebsiteAudit`), `src/core/full-audit/types.ts` (`FullWebsiteAuditReport`, `ActionItem`, `EFFORT_BY_CATEGORY`, `DataProvenanceReport`), `src/engine/pixelCalculator.ts` (`TITLE_PIXEL_LIMIT=580`, `META_DESC_PIXEL_LIMIT=920`), `src/packs/hotel/brand-guardrails.ts` (`BRAND_GUARDRAILS`, `validateBrandCompliance`).
- **Deliverables:** `src/core/reporting/pptx-report.ts` (`buildAuditPptxReport`), `src/core/reporting/html-report.ts`, `src/core/reporting/pdf-report.ts`, `src/app/api/audit-report/route.ts`, `src/components/ExecutiveMemoModal.tsx`, `src/components/ExecutivePitchDeckModal.tsx`.
- **Navigation & Console:** `src/components/shell/nav-config.ts`, `src/app/(app)/platform/page.tsx`, `src/components/OperatorConsole.tsx`, `src/components/PlatformPanels.tsx`.

### 3.2 Gaps Identified
- **Fragmented Experience:** No `/start` route exists; dashboard hero links to separate ad-hoc audit/report views instead of driving one guided, resumable 5-stage pipeline.
- **Non-Resumable Orchestration & Memory State:** `crawl-property/route.ts` uses in-memory `CRAWL_CACHE`; `audit-runner.ts` audits only the homepage/single URL (`fetchOk`) plus optional robots/llms rather than aggregating across a chunked `crawl_run_id` site crawl, and neither stage state nor timings are persisted in Supabase.
- **No `tenant_id` on `crawl_runs` / `task_runs`:** `0002_task_runs.sql` and `0003_site_crawl.sql` only carry `property_id`.
- **Unpriced Fix List:** `ActionItem` has `priority` (`P0..P3`) and `effort: "low" | "medium" | "high"`, with no hours table (`src/config/fix-effort.ts`), no owner role (`dev | content | seo`), no per-tenant hourly rate setting, no `price = hours * rate`, and no `impact / effort` ranking.
- **Deck / Memo Gaps:** `pptx-report.ts` and `ExecutiveMemoModal.tsx` do not consume hotel brand-taxonomy rules (`Full Flag Brand` vs `Soft Brand.com` vs `Soft Vanity` vs `Independent` — note `"Soft Vanity"` uses vanity domain focus while `"Full Flag Brand"` obeys franchise suffix/length caps in `brand-guardrails.ts`), do not surface pixel-budget issue rows (`title > 580px`, `meta > 920px`), do not attach per-metric `OutcomeProvenance`, and lack an explicit `"What we did NOT measure"` slide in `buildAuditPptxReport`.
- **Observability & Navigation Focus:** No p50/p90 time-to-deck or zero-retry completion rate panel on `/platform`. Non-flagship tools are spread directly across primary navigation instead of grouped under a `Labs` nav section badged from `src/config/feature-status.ts`.

### 3.3 Data Model & API Design

#### Supabase Migration (`supabase/migrations/0007_flagship_runs.sql`)
1. Backfill `tenant_id text not null default 'default'` onto `public.crawl_runs` & `public.task_runs` (with RLS).
2. **`public.tenant_settings`**:
   - `tenant_id text primary key`
   - `hourly_rate_usd numeric(10,2)` (nullable; default unset until tenant configures, or configurable default approved during ADR review)
   - `effort_overrides jsonb not null default '{}'::jsonb` (per-issue-category hours override)
   - `updated_at timestamptz not null default now()`, RLS enabled.
3. **`public.flagship_runs`**:
   - `id uuid primary key default gen_random_uuid()`
   - `tenant_id text not null`, `property_id uuid not null references public.properties(id) on delete cascade`
   - `target_url text not null`, `taxonomy text` (`full_flag | soft_brand | soft_vanity | independent`)
   - `crawl_run_id uuid references public.crawl_runs(id) on delete set null`
   - `status text not null check (status in ('pending','running','completed','failed'))`
   - `current_stage text not null check (current_stage in ('autofill','crawl','audit','fix_list','deliverables'))`
   - `had_manual_retry boolean not null default false`
   - `started_at timestamptz not null default now()`, `ended_at timestamptz`, `total_duration_ms integer`
   - `fix_list jsonb not null default '[]'::jsonb`, `audit_report jsonb`, `summary jsonb not null default '{}'::jsonb`
   - RLS + index `(tenant_id, property_id, started_at desc)`.
4. **`public.flagship_run_stages`**:
   - `id uuid primary key default gen_random_uuid()`
   - `run_id uuid not null references public.flagship_runs(id) on delete cascade`
   - `tenant_id text not null`, `property_id uuid not null`
   - `stage text not null check (stage in ('autofill','crawl','audit','fix_list','deliverables'))`
   - `status text not null check (status in ('pending','running','completed','failed'))`
   - `started_at timestamptz`, `ended_at timestamptz`, `duration_ms integer`, `error text`
   - `cursor jsonb not null default '{}'::jsonb` (e.g. crawl page cursor for chunk resume), `artifact_refs jsonb not null default '{}'::jsonb`
   - `unique (run_id, stage)`, RLS + index `(tenant_id, property_id, stage)`.

#### Orchestration Routes & Priced Fix List
- `POST /api/flagship/runs`: create or find resumable `flagship_run` for `(tenantId, propertyId, targetUrl)` and execute Stage 1 (`autofill`).
- `POST /api/flagship/runs/[id]/step`: advances exactly one chunk (`crawl` executes `processCrawlBatch` with `batchSize=10..15`, persisting `crawl_pages` & updating `cursor`; subsequent calls run `audit` -> `fix_list` -> `deliverables`). If a stage fails (`status = 'failed'`), retrying picks up from that exact failed stage and sets `had_manual_retry = true`.
- `GET /api/flagship/runs/[id]`: returns run, stages, timings, priced fix list, provenance summary (tenant-filtered).
- `src/config/fix-effort.ts`: deterministic mapping keyed by issue category / issueId -> `{ impact: "high" | "med" | "low", defaultHours: number, ownerRole: "dev" | "content" | "seo" }`.
  - Score sort key: `impactWeight(high=3, med=2, low=1) / hours`.
  - Price calculation: `hours * hourlyRate` when tenant sets `hourlyRate`, provenance `"estimated"` with explicit formula `"hours * tenantRate"`; if rate unset, `price = null` and provenance `"unavailable"` with prompt to configure hourly rate in Settings.
- **Navigation Refactor (`src/components/shell/nav-config.ts`):** Primary nav retains **Dashboard (`/start` / `/`)**, **Website Audit (`/audit`)**, **Keywords (`/keywords`)**, **Reports (`/reports`)**, **Settings (`/settings`)**; secondary modules (`/geo/*`, `/tasks`, `/platform`, `/tools/*`, `/search-console`) move cleanly into a **Labs** section with status badges read from `src/config/feature-status.ts`.

### 3.4 Free vs Paid Data Sources (W1)
| Capability | Source | Cost | Env Vars / Notes |
|---|---|---|---|
| Autofill & chunked site crawl | `safeFetch` + Cheerio/regex HTML parser + `robots.txt`/sitemap | Free | Respects SSRF egress guard (`src/lib/security/egress.ts`) |
| Technical, heading, pixel, schema & guardrail audit | `rules/`, `pixelCalculator.ts`, `brand-guardrails.ts`, `audit-runner.ts` | Free | 100% deterministic server/client rules |
| Fix effort & pricing | `src/config/fix-effort.ts` + Supabase `tenant_settings` | Free | Pure arithmetic (`hours * rate`), zero AI-invented pricing |
| Client-ready PPTX & Executive Memo | `pptxgenjs` (`pptx-report.ts`), HTML/PDF report writers, `ExecutiveMemoModal` | Free | In-memory buffer streamed cleanly |
| Optional GSC / AI enrichment inside deck | `gsc/client.ts` / visibility store | Free / Optional BYOK | Shown only if connected; otherwise listed on `"What we did NOT measure"` slide |

### 3.5 Acceptance Tests (W1)
1. `tests/flagship-e2e.test.ts`: Uses local HTML fixtures for a small multi-page hotel site (no network), runs all stages (`/start` orchestrator -> autofill -> chunked crawl -> full audit -> priced fix list -> `buildAuditPptxReport` + memo), produces a valid `.pptx` binary buffer, verifies stage timings (`started_at`, `ended_at`, `duration_ms`) are persisted, pixel-budget + taxonomy checks appear, and `"What we did NOT measure"` slide renders unavailable sources honestly.
2. `tests/flagship-resume.test.ts`: Injects a failure during `crawl` batch 2 or `audit`, asserts run pauses with stage `failed` and preserves completed prior stages + cursor, then resumes and completes cleanly.
3. `tests/fix-pricing.test.ts`: Verifies `impact / effort` ordering, exact `hours * rate` arithmetic + formula string, `"unavailable"` price when tenant rate is unset, and `tenant_settings` overrides.
4. `tests/flagship-tenant-isolation.test.ts`: Proves Tenant A cannot read, advance, or delete Tenant B's `flagship_runs` or `tenant_settings`.
5. `tests/nav-labs.test.ts`: Asserts main nav shows flagship flow, Audit, Keywords, Reports, Settings, and secondary modules sit under `Labs` with `feature-status.ts` badges.

---

## 4. Workstream W2 — Outcomes Front and Centre

**Branch:** `w2-outcomes` (branched after `w1-flagship` merges)

### 4.1 What Already Exists
- **Core Outcome Types & Math:** `src/core/outcomes/types.ts` (`OutcomeProvenance`, `ChangeEvent` [has `tenantId?: string`, **lacks `propertyId`**], `OutcomeRecord`), `src/core/outcomes/windows.ts` (`planWindows` with 28-day windows & 3-day GSC lag, `selectControlPages`), `src/core/outcomes/measure.ts` (`measureChange`), `src/core/outcomes/record.ts` (`recordChange`).
- **Ephemeral Store:** `src/core/outcomes/store.ts` (JSONL reads/writes to `seoStudioDataFile` under `SEO_STUDIO_DATA_DIR` / `os.tmpdir()`).
- **L2 DiD Estimator:** `src/core/judgment/types.ts`, `src/core/judgment/index.ts` (`judgeOutcomes`), `src/core/judgment/estimate.ts` (`perChangeEffect`, `counterfactual`, `aggregateByKind`).
- **API & Triggers:** `src/app/api/outcomes/route.ts` (`GET`, `POST` `record|measure|judge`), `src/app/api/platform/[...path]/route.ts` (records change on deploy), `src/core/gsc/client.ts` (`getGscSearchAnalytics`, `isGoogleConfigured`).
- **Existing UI:** `src/components/PlatformPanels.tsx` (`OutcomesPanel`), `src/components/pages/SearchConsoleClient.tsx`.

### 4.2 Gaps Identified
- **Cross-Tenant Bug & Missing `propertyId`:** `ChangeEvent` & `OutcomeRecord` lack `propertyId`. `src/app/api/outcomes/route.ts` calls `readChanges()` and `readOutcomes()` without filtering on `tenantId` or `propertyId` (Tenant A sees all tenants' changes/outcomes and `measure` iterates across all tenants).
- **Ephemeral File Store:** `src/core/outcomes/store.ts` persists only to JSONL on disk (`/tmp` on Vercel).
- **No Scheduled Auto-Measurement:** Measuring happens only manually via `POST /api/outcomes { action: "measure" }`; there is no signed Vercel Cron endpoint (`/api/outcomes/measure`) or `vercel.json` cron schedule.
- **No Ship/Fix Integration:** W1 fix-list items have no `"I shipped this"` button wired to `recordChange()`.
- **No Property-Level Outcomes UI / Timeline / Case Study:** Users lack per-fix before/after clicks/impressions/CTR/position vs control delta, `"measuring — complete on <date>"` countdown badges, a per-property GSC clicks timeline chart with deployed-change markers, and an honest 1-page Case Study PDF/Google Doc generator (refusing when `provenance !== "measured"` or `!afterComplete`, supporting property anonymization -> `category + city`).

### 4.3 Data Model & API Design

#### Supabase Migration (`supabase/migrations/0008_outcomes.sql`)
1. **`public.changes`**:
   - `id text primary key` (`chg_<sha256_prefix>`)
   - `tenant_id text not null`, `property_id uuid not null references public.properties(id) on delete cascade`
   - `site_url text not null`, `page_url text not null`, `kind text not null`, `summary text not null`
   - `applied_at timestamptz not null`, `fix_ref text`
   - `provenance text not null check (provenance in ('measured','estimated','unavailable'))`
   - `created_at timestamptz not null default now()`
   - RLS + index `(tenant_id, property_id, applied_at desc)`.
2. **`public.outcomes`**:
   - `id text primary key` (`out_<sha256_prefix>`)
   - `tenant_id text not null`, `property_id uuid not null references public.properties(id) on delete cascade`
   - `change_id text not null references public.changes(id) on delete cascade`
   - `site_url text not null`, `page_url text not null`
   - `measured_at timestamptz not null`, `provenance text not null check (provenance in ('measured','estimated','unavailable'))`, `reason text`
   - `window_days integer not null default 28`, `after_complete boolean not null`
   - `before_start date not null`, `before_end date not null`, `after_start date not null`, `after_end date not null`
   - `changed_metrics jsonb not null`, `control_metrics jsonb`
   - `unique (change_id, after_end)`, RLS + index `(tenant_id, property_id, measured_at desc)`.

#### Adapter, Cron & Case Study Flows
- **Store (`src/core/outcomes/store.ts`):** Supabase when `isSupabaseConfigured()` (always filtering `.eq("tenant_id", tenantId).eq("property_id", propertyId)`), `fs` JSONL fallback ONLY in local dev/test when Supabase is unconfigured (also enforcing in-memory tenant + property filters).
- **Scheduled Measurement (`GET/POST /api/outcomes/measure` + `vercel.json`):**
  - Authenticated by `CRON_SECRET` (`Authorization: Bearer ...` timing-safe check) OR authenticated operator session.
  - Selects incomplete outcomes or unmeasured changes whose `after.endDate` has advanced since `measured_at` in small batches (e.g. `batchSize=10`), runs `measureChange()`, upserts idempotently into `outcomes`.
- **UI & Case Study Generator (`src/core/outcomes/case-study.ts` + `/outcomes` or `/reports/case-study`):**
  - Inputs: `{ tenantId, propertyId, changeIds[], anonymize: boolean }`.
  - **Hard Guard:** Rejects with `422` if any selected change lacks an `OutcomeRecord` with `provenance === "measured"` and `afterComplete === true` (or lacks measured changed metrics).
  - Emits 1-page structured case study (HTML/PDF via `pdf-report` style + Google Docs block format via `src/lib/google.ts`): dates, what changed (`summary`), measured before/after (`clicks`, `impressions`, `ctr`, `position`), control-group delta + counterfactual note, and mandatory caveats (seasonality, concurrent changes in window). When `anonymize=true`, replaces property name/URL/domain with `[${category} hotel in ${city}, ${state}]`.

### 4.4 Free vs Paid Data Sources (W2)
| Capability | Source | Cost | Env Vars / Notes |
|---|---|---|---|
| Change & outcome storage | Supabase PostgreSQL (`changes`, `outcomes`) | Free tier / existing | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`; dev fallback to `SEO_STUDIO_DATA_DIR` |
| Search performance before/after & timeline | Google Search Console API (`src/core/gsc/client.ts`) | Free (owner Search Console property) | `GOOGLE_SERVICE_ACCOUNT_B64` / `JSON`; when unset -> `"unavailable"` + connect CTA |
| Scheduled re-measurement | Vercel Cron + `CRON_SECRET` | Free (Vercel hobby/pro cron) | Signed bearer verification in `.env.example` |
| Case Study export | Built-in PDF/HTML writer + optional Google Docs API | Free | Docs upload optional via existing Workspace SA |

### 4.5 Acceptance Tests (W2)
1. `tests/outcomes-measure.test.ts`: Mocked GSC rows covering:
   - Improvement case (`provenance: "measured"`, positive deltas vs control).
   - Regression case (`provenance: "measured"`, negative deltas vs control).
   - Incomplete-window case (`afterComplete: false`, UI/API returns `"measuring — complete on <date>"`).
   - No-GSC case (`isConfigured() === false` -> `provenance: "unavailable"`, zero invented numbers).
2. `tests/outcomes-tenant-isolation.test.ts`: Proves Tenant A cannot read, record, or measure Tenant B changes/outcomes, and `property_id` filters isolate multiple hotels under one tenant.
3. `tests/outcomes-cron.test.ts`: Verifies unsigned calls return `401`, valid `CRON_SECRET` batches idempotently update completed windows without duplicating rows.
4. `tests/case-study.test.ts`: Asserts generator throws/refuses (`422`) for `"unavailable"`, `"estimated"`, or `afterComplete: false` records; asserts unmeasured numbers never appear; asserts `anonymize: true` strips property name & domain cleanly.

---

## 5. Workstream W3 — Hotel Vertical Depth (4 Features)

**Branch:** `w3-hotel-depth` (branched after `w2-outcomes` merges)
**Gate:** Each of the 4 features is registered in `src/config/feature-status.ts` so UI badges accurately reflect `"live" | "beta" | "coming_soon"` depending on configured adapters/credentials.

### 5.1 What Already Exists
- **W3.1 Local / GBP Foundations:** `src/core/claude-seo/agents/seo-maps.md`, `src/core/claude-seo/agents/seo-local.md`, `src/tasks/google-map-citation/*` (deterministic NAP/checklist task), `src/packs/hotel/templates.ts` (`Local SEO & GBP Checklists`).
- **W3.2 Brand / OTA Terms:** `src/config/geo.ts` (`OTA_AND_NOISE_TERMS`: Booking.com, Expedia, Hotels.com, Tripadvisor, Agoda, Trivago, Kayak, Priceline, etc.), `src/core/gsc/client.ts`.
- **W3.3 Schema & Page Classification:** `src/packs/hotel/schema-rules.ts` (`Offer`), `rules/hotel/index.ts`, `rules/universal/schema-context.ts` (checks orphaned `Offer` vs `Product`/`Hotel`/`Service`), `src/packs/classifier.ts` & `src/packs/types.ts` (`PackPageType`), `src/core/crawler/parser.ts` (JSON-LD extraction).
- **W3.4 Keyword Intents & Reporting:** `src/packs/hotel/keywords.json` (78 keywords across 6 categories), `src/core/gsc/types.ts` (`"date"` dimension supported in `GscSearchAnalyticsQuery`), `src/core/reporting/pptx-report.ts`.

### 5.2 Gaps Identified
- **W3.1 GBP + Local Pack:** No live `GbpProvider` adapter (neither OAuth Business Profile API nor normalized manual CSV/paste import) comparing GBP primary category (`Hotel` / lodging), NAP vs site JSON-LD & footer, website URL/UTM, hours, attributes, photo count/recency, review count/rating trend, and description/Q&A against real property snapshots. No `SerpProvider` adapter exists for local pack ranking (DataForSEO / SerpApi / manual CSV).
- **W3.2 OTA vs `brand.com` on Brand Searches:** No detector classifies brand search queries from property profile variants or flags high-impression brand queries (`position <= 1.5` & `CTR < benchmark`) as `"likely OTA/meta interception"`; no `SerpProvider` domain tracker lists OTA domains/Google Hotels unit outranking `brand.com`; no deterministic brand-defense recommendation mapper exists.
- **W3.3 Room / Offer Schema:** `HOTEL_SCHEMA_RULES` lacks `HotelRoom` and hotel-specific `Offer` (`validFrom`, `validThrough`, `availability`); `src/packs/classifier.ts` / `PackPageType` lacks `room` and `offer` (package) detection signals in crawler & pack classifier; `schema-context.ts` checks `Product/Hotel/Service` but not `Hotel -> containsPlace -> HotelRoom` and `Offer.itemOffered -> HotelRoom | Service`; the UI schema builder lacks crawl-prefilled `HotelRoom` / `Offer` templates.
- **W3.4 Seasonal Keyword Calendar:** No 16-month GSC monthly timeseries aggregator exists to compute `month / annual_mean` seasonality index (with `>= 12` complete months rule -> `"insufficient history"`), merge `keywords.json` intents or labeled Trends CSV imports, calculate `peak - N weeks` publish dates, or emit CSV/Sheets + 1 PPTX calendar slide.

### 5.3 Data Model & Adapter Design

#### Provider Interfaces (`src/core/adapters/serp.ts`, `src/core/adapters/gbp.ts`)
- **`GbpProvider`:**
  - Implementations: `GoogleBusinessProfileOAuthAdapter` (when user OAuth tokens exist), `ManualGbpImportAdapter` (normalized CSV/JSON fields uploaded by operator), `UnavailableGbpAdapter` (default when neither provided).
  - Emits `GbpAuditReport` with strict `provenance` (`"measured"` for live OAuth or `"measured"` tagged `source: "manual_import"` with import date vs `"unavailable"`).
- **`SerpProvider`:**
  - Configured by `SERP_PROVIDER=none | dataforseo | serpapi | manual_csv` (default `"none"` in `.env.example`, zero external network calls by default).
  - When disabled (`"none"`), returns `{ provenance: "unavailable", reason: "SERP provider disabled (set SERP_PROVIDER & credentials)" }`. Local pack rank and OTA SERP positions display `"unavailable"`, while free GSC brand CTR proxy runs automatically when GSC is connected.

#### Supabase Migration (`supabase/migrations/0009_hotel_depth.sql`)
1. **`public.gbp_snapshots`** (`id`, `tenant_id`, `property_id`, `source` [`gbp_oauth` | `manual_csv` | `unavailable`], `provenance`, `payload jsonb`, `checks jsonb`, `captured_at`, RLS).
2. **`public.serp_snapshots`** (`id`, `tenant_id`, `property_id`, `provider` [`dataforseo` | `serpapi` | `manual_csv` | `none`], `provenance`, `query text`, `local_pack jsonb`, `ota_positions jsonb`, `serp_features text[]`, `measured_at`, RLS).
3. **`public.seasonal_calendars`** (`id`, `tenant_id`, `property_id`, `months_evaluated integer`, `status` [`ready` | `insufficient_history`], `provenance`, `calendar_json jsonb`, `lead_weeks integer`, `generated_at`, RLS).

#### Rule & Schema Additions (W3.3 & W3.4)
- Extend `PackPageType` / classifier or hotel sub-classifier (`src/packs/types.ts`, `src/packs/classifier.ts`, `src/core/crawler/parser.ts`) cleanly without breaking existing pack tests (either adding optional `room` / `offer` hotel signals mapped or updating pack parity tests explicitly).
- `src/packs/hotel/schema-rules.ts` & `rules/universal/schema-context.ts`:
  - `HotelRoom`: required (`name`, `bed` or `occupancy` — note: validate schema.org `HotelRoom` properties `name`, `description`, `occupancy`, `bed`, `amenityFeature`, `floorSize` when known; cite `https://schema.org/HotelRoom`).
  - `Offer`: required (`priceCurrency`, `price`, `url`, `itemOffered`, `availability`), recommended (`validFrom`, `validThrough`); parent validation enforces `Hotel -> containsPlace -> HotelRoom` and `Offer.itemOffered -> HotelRoom | Service` (cite `https://schema.org/Offer` and `https://schema.org/Hotel`).
  - Schema builder templates prefill strictly from crawled DOM/JSON-LD fields, leaving unknown room sizes/prices blank rather than inventing values.
- Seasonal calendar math (`src/core/hotel/seasonal-calendar.ts`):
  - Queries GSC `dimensions: ["date", "query"]` for 16 months (`~485 days`).
  - Groups by `YYYY-MM`, drops partial edge months when incomplete, checks `completeMonths >= 12` (else `{ status: "insufficient_history", provenance: "unavailable" }`).
  - Index: `seasonalityIndex = monthImpressions / annualMeanImpressions` (provenance: `"estimated"`, explicit formula recorded). Recommended publish date: `firstDayOfPeakMonth - leadWeeks * 7 days`. Merges `src/packs/hotel/keywords.json` seasonal intents & optional labeled Trends CSV (`source: "imported_csv"`).

### 5.4 Free vs Paid Data Sources (W3)
| Feature | Free Source (Default) | Paid / Restricted Source (Opt-In) | Degraded Behavior Without Paid Source |
|---|---|---|---|
| **W3.1 GBP & Local Pack** | Operator CSV/paste GBP import; site JSON-LD & footer NAP comparison (`0` cost) | GBP APIs via owner OAuth (`GBP_CLIENT_ID`, `GBP_CLIENT_SECRET`); Local pack rank via `SerpProvider` (`DATAFORSEO_*` or `SERPAPI_API_KEY`) | GBP fields checked from manual import (or marked `"unavailable"`); local pack rank explicitly labelled `"unavailable"` |
| **W3.2 OTA vs `brand.com`** | GSC brand queries (`position <= 1.5` vs configurable CTR benchmark table + rule-based fixes) | `SerpProvider` (`SERP_PROVIDER=dataforseo|serpapi`) or manual SERP CSV for OTA domain ranking & Hotel Units | Shows GSC brand-interception proxy & deterministic brand-defense rules; OTA SERP table shows `"unavailable — SERP provider not configured"` |
| **W3.3 Room / Offer Schema** | Crawler + `schema-rules.ts` + schema builder templates | None | 100% free & deterministic |
| **W3.4 Seasonal Calendar** | 16-mo GSC API + `src/packs/hotel/keywords.json` + optional Google Trends CSV | None | `< 12` months GSC history returns `"insufficient history"`; Trends CSV optional and labelled imported |

### 5.5 Acceptance Tests (W3)
1. `tests/hotel-gbp.test.ts`: Covers OAuth mock, manual CSV import, missing/unavailable adapter, primary category & NAP/URL/UTM mismatch detection, and local pack rank `"unavailable"` when `SERP_PROVIDER=none`.
2. `tests/hotel-ota-defense.test.ts`: Tests brand-query interception flagging (`position <= 1.5` & low CTR), explicit benchmark assumption exposure, `SerpProvider` disabled vs DataForSEO/SerpApi/CSV fixture OTA ranking (`Booking.com`, `Expedia`, `Google Hotels`), and deterministic recommendations.
3. `tests/hotel-room-offer-schema.test.ts`: HTML/JSON-LD fixtures for valid `Hotel -> containsPlace -> HotelRoom` and `Offer -> itemOffered -> HotelRoom | Service`, missing required fields, wrong/orphaned parent, plus crawler room/offer detection and schema builder no-hallucination prefill test.
4. `tests/hotel-seasonal-calendar.test.ts`: Synthetic 16-month GSC daily/monthly rows with known peaks -> asserts exact peak month, `month / annual_mean` index, and `peak - N weeks` publish date; `< 12` months fixture -> asserts `"insufficient history"`; labeled Trends CSV merge; PPTX 1-slide & CSV export.
5. `tests/hotel-depth-tenant-isolation.test.ts`: Tenant A vs Tenant B isolation across `gbp_snapshots`, `serp_snapshots`, and `seasonal_calendars`.

---

## 6. Approved Architecture Decisions & Base-Branch Resolution

Decisions #2–#6 below are **approved and locked** as of `2026-11-29`:

1. **Base branch (`w0-trust` rebase blocker verified on `2026-11-29`):**
   - `origin/fix/repo-health` does not exist. The instruction was to merge PR #92 (`v4/0-roadmap-adr`) and PR #93 (`fix/ai-status-and-free-tools`) into `main` first, then rebase `w0-trust`.
   - **Blocker found:** `origin/v4/0-roadmap-adr` (PR #92 @ `2943190`) is currently **failing CI** (`Node · TypeScript · Next.js`: `tests/trained-properties-hygiene.test.ts` failed after `auto: update 2026-11-29 06:54`, while the fix commit `222cba4` landed on `origin/v4/1-operator-loop`), **and** PR #92's `e4181ca` conflicts with PR #93 across **6 shared files** (`src/app/api/ai-training/route.ts`, `src/components/shell/AppShell.tsx`, `src/components/shell/WorkspaceContext.tsx`, `src/components/shell/ai-status.ts`, `src/core/training.ts`, `tests/ai-status.test.ts`).
   - Meanwhile **PR #93 (`58232bc`) is 9/9 green** (`mergeStateStatus: CLEAN`).
   - **Recommended order:** Merge PR #93 (`fix/ai-status-and-free-tools`) first (or cherry-pick only PR #92's v4 ADR/ML commits `3f0ec60` + `5807028` cleanly onto `main`), then rebase `w0-trust` onto `main` before coding W0.
2. **W0.3 Privacy Scope:** Include `src/config/properties.json` (162 entries) and `src/data/trained-keyword-matrices.ts` (`TRAINED_KEYWORD_DELIVERABLES`) alongside `src/data/trained-properties.json` (311 entries on `main`) in both working-tree removal/demo replacement and the prepared maintainer `git filter-repo` commands (never run destructively without explicit maintainer execution).
3. **Tenant Identity & Auth:** Align `tenant_id` to `principal.organizationId` in `src/lib/platform/auth.ts` as single source of truth; explicitly validate Supabase Auth JWTs on incoming requests, resolve active organization membership, reject mismatched `tenant_id`, and preserve cryptographic signature, expiration, and explicit `organizationId` enforcement for `cw_session` tokens.
4. **W0.2 Deploy Check Target:** Configure `.github/workflows/deploy-check.yml` against `vars.PRODUCTION_URL` (`https://seo-studio-one.vercel.app` only after the owner confirms Vercel Git is linked to `nurunnobejisan/seo-studio` `main` branch and serves production there).
5. **Pricing & CTR Defaults (W1 / W3.2):**
   - **W1 unconfigured tenants:** `price` returns `null` with UI prompt `"Set hourly rate in Settings"` (provenance `"unavailable"`, zero hardcoded `$150/hr` fallback).
   - **W3.2 brand-query CTR benchmark:** Default to `position <= 1.5` and `CTR < 0.35` (`35%`), configurable per tenant/property.
6. **W3 API Access:**
   - **W3.1 GBP:** Launch with manual CSV/paste `"live"` and gate Google Business Profile OAuth behind `"beta"` / `"coming_soon"`.
   - **W3.1 / W3.2 `SerpProvider`:** Default `SERP_PROVIDER=none` (no-op/unavailable), implementing a shared `SerpProvider` interface with `manual_csv` + `DataForSEO` first (or `SerpApi` drop-in via the same interface).
