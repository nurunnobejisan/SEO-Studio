# ADR-v4-00 — SEO Studio v4 roadmap execution architecture

- **Status:** Proposed — PR #0 (GitHub #92), for operator review. The follow-up hardening commit
  fixes the ADR-fixing items that are safe to land without starting a workstream; it does **not**
  implement WS1–WS4.
- **Date:** 2026-11-29
- **Baseline:** `origin/main` @ `1084211` (PR #0 branch `v4/0-roadmap-adr`).
- **Scope:** Inventory and design for workstreams 1–4, plus small doc/test/guard fixes recorded in
  §1. Workstream N+1 does not start
  until workstream N's PR is green on
  `npm run typecheck && npm run lint && npm test && npm run lint:seo && npm run test:seo && npm run train:validate`
  (plus `pytest tests/python` when `ml/` changes).
- **Decision rule:** items marked **OPEN DECISION** are not guesses. They are blocked on the
  operator and must be resolved in the relevant workstream PR, not silently assumed.

---

## 1. Verified starting facts (and corrections)

Every fact in the brief was re-checked against the files at the baseline. Most hold; five need
correction or qualification.

| # | Brief fact | Result | Evidence |
|---|---|---|---|
| 1 | `healing/scheduler.ts` / `approval.ts` keep state in in-memory `Map`s | **Correct** | `healing/scheduler.ts:92-93` (`schedules`, `queue`), `healing/approval.ts:115` (`requests`), `healing/rollback-store.ts:45-46` (`byId`, `byTarget`), `healing/events.ts:39-40` (`events`, `listeners`). Module-level counters (`counter`, `sequence`, `runCounter`) hold IDs only, not tenant data. |
| 2 | `DEFAULT_AUTOPILOT_POLICY = { enabled: false, maxRisk: "low" }` | **Correct** | `healing/approval.ts:15`. |
| 3 | "Neither factory is referenced from `src/` — the loop is not wired into the app" | **Half wrong.** Literally true for `src/`, but the factories **are** used by `platform/gateway.ts:245-252`, `platform/durable.ts:124`, `platform/worker.ts:56-65`, and `platform/index.ts:26`. The gateway is mounted into the Next app at `src/app/api/platform/[...path]/route.ts` through the `globalThis`-memoised `src/lib/platform/runtime.ts`, which persists to NDJSON via `createJsonFileAdapter`. So approvals/schedules have HTTP routes, but there is **no cron tick, no durable shared store, and no serverless-safe worker invocation**. | `platform/gateway.ts:388` routes (`v1/schedules`, `v1/approvals`, `v1/deployments`), `src/lib/platform/runtime.ts:40-63,104-110`. |
| 4 | `cms/` has `deploy.ts` + wordpress/webflow/shopify/custom adapters + `vault.ts`/`credentials.ts` | **Correct** | Also `factory.ts`, `oauth/{state,shopify}.ts`, `runtime/seo-autofix.ts`, `types.ts`, `index.ts`. `cms/deploy.ts:86-183` already does snapshot → apply → verify → restore-on-fail. |
| 5 | `src/core/outcomes/` has record/measure/store/windows | **Correct** | `record.ts`, `measure.ts`, `store.ts`, `windows.ts`, `types.ts`, `index.ts`. Gap: `store.ts` writes JSONL to `seoStudioDataFile`; `ChangeEvent.tenantId` is **optional** (`types.ts:27`) and there is **no `property_id` anywhere** in the outcome model. |
| 6 | `ai/router.ts`: Tier 1 → cheap model / v1 QLoRA adapter (`V1_ADAPTER_TASKS` only); Tier 2 → frontier for `rag_synthesis` and entity-gap | **Partly wrong.** The lists exist (`router.ts:18-40`), but `routeTask()` (`:112-139`) never calls `isV1AdapterTask`; any configured `seo-studio-tuned` provider is picked for **all** Tier 1 tasks. The real serving allow-list is enforced in `src/core/claude.ts:369-374` (plus `AI_ADAPTER_MODE` / `AI_ADAPTER_CANARY_PCT` in `src/core/ai/adapter-mode.ts` and the model registry). **Fixed in PR #0 follow-up:** `routeTask()` now calls `isV1AdapterTask`, so the router no longer offers the adapter to other Tier 1 tasks; `claude.ts` remains the effective serving gate. | `ai/router.ts:42-44,112-138`; `tests/custom-model-provider.test.ts`; `src/core/claude.ts:371-374,417-421`. |
| 7 | `ml/train/config.py` allow-lists bases by licence; `Qwen/Qwen3.5-*` (Apache-2.0) allowed | **Correct, with a caveat.** The entry is a **pattern** (`config.py:54`) and `resolve_base_model()` matches on a `startswith` of the final path segment (`:77-84`). No exact Qwen3.5 repo id has been verified against a model card yet. | `ml/train/config.py:44-55,68-90`. |
| 8 | `ml/eval/golden/cases.jsonl`: 52 frozen cases, hash in `docs/ml/DATA_CARD.md` | **Correct.** SHA-256 `3d9514129d6a694fed90fa9a52039806bfa687e6b51c757998b4e05bcd6a3a84`, 52 rows, 14 schema / 12 metadata / 10 rag / 8 classification / 8 entity-gap. | `ml/eval/golden/cases.jsonl`, `docs/ml/DATA_CARD.md:5-16`. |
| 9 | Source mix: repo-synthetic 19, commoncrawl 14, wikidata 7, google-search-central 7, schemaorg 5 | **Correct for the JSONL.** But `docs/ml/DATA_CARD.md:49-60` claims repo-synthetic **26**, wikidata **9**, GSC **12** (sum 66, not 52). **Fixed in PR #0 follow-up:** the card's source table now matches the JSONL; its licence column and per-task table were already right. The JSONL and its frozen hash are unchanged. | Counted from JSONL; `docs/ml/DATA_CARD.md:49-70`. |
| 10 | Several repo-synthetic cases name a real client (The Nines, Portland) | **Correct and worse than stated.** Six cases reference `thenines.com` / `domainHash e4810d425bbb39d9`: 5 `repo-synthetic` plus **one `commoncrawl`-sourced `page_classification` case**. The Nines appears twice in `src/data/trained-properties.json` (311 entries total). **Fixed in PR #0 follow-up:** `DATA_CARD.md` now states the six-case count and marks the file internal-only; the frozen JSONL is unchanged and must never be re-exported publicly. | `ml/eval/golden/cases.jsonl` rows 1, 2, 3, 15, 16, 37; `src/data/trained-properties.json:443,3023`; `docs/ml/DATA_CARD.md`. |
| 11 | `ml/eval/golden_v2/cases.jsonl` is EMPTY; gate ≥75 + ≥75, `humanReviewed:true`, zero leakage | **Correct.** `scripts/check-golden-v2.ts:155` enforces `humanReviewed: true`; `:186-193` enforces 75/75. **Fixed in PR #0 follow-up:** the script now also rejects host/domainHash overlap with the frozen v1 golden set (`--golden-v1`), as `golden_v2/README.md:12-14` requires. | `scripts/check-golden-v2.ts`, `tests/golden-v2-check.test.ts`, `ml/eval/golden_v2/README.md:10-32`. |
| 12 | `src/data/trained-properties.json` = 311 properties | **Correct.** | Parsed as a 311-element array. |
| 13 | "no in-memory schedulers / setInterval in serverless" (global rule) | **Partly fixed in PR #0 follow-up:** the unawaited patch write is gone and `start()` is documented as long-running-worker-only. The `setInterval` poller remains for the standalone worker; the v4 cron-signed tick must call `tick()` and never `start()`. | `platform/worker.ts:47-67,146-158`. |

### Additional risks found while reading

- **Risk tiers disagreed across layers — fixed in PR #0 follow-up.** `ai/patch/validator.ts` now
  imports `FIELD_TRIAGE_RISK` from `healing/triage.ts`, so both layers use the same table:
  `canonical_url` is `high`, `json_ld_schema` is `low`, `title` is `medium`. A schema-only fix is
  now genuinely `low` at deploy time, matching `docs/SELF_HEALING_PIPELINE.md:67`, while title and
  canonical changes stay gated.
- **RLS is enabled but has no policies.** `supabase/migrations/0001_init.sql` and `0005_enterprise_clients.sql`
  call `enable row level security` without any `create policy`; `src/lib/supabase.ts:12-13` uses
  `SUPABASE_SERVICE_ROLE_KEY`, which bypasses RLS entirely. Adding policies alone would not
  isolate tenants — the repository layer must filter by `tenant_id` **and** `property_id`, and
  RLS must be exercised with a JWT-scoped (anon/authenticated) client in tests.
- **Existing platform state is not durable across instances.** `src/lib/platform/runtime.ts`
  caches a singleton on `globalThis` backed by `.platform-data` NDJSON (or `/tmp` on Vercel).
  This is why overlapping ticks can double-run today.
- **Unawaited writes in the current worker — fixed in PR #0 follow-up.** `platform/worker.ts`
  now calls the synchronous `PatchStore.put` directly inside the callback. The v4 tick must still
  avoid `void db…`/`void fetch…` patterns for async writes.
- **No `vercel.json` exists.** Scheduling must be added explicitly (Vercel Cron or GitHub
  Actions calling a signed endpoint).

### PR #0 follow-up disposition

Fixed in this PR: router allow-list (§1 #6), stale data-card counts (§1 #9), client-data warning
(§1 #10), golden-v1 leakage guard (§1 #11), risk-tier unification (Additional risks), and the
unawaited patch write (§1 #13).

Still open and deliberately **not** guessed: public-benchmark client scrubbing (WS4), exact
Qwen3.5 repo id/licence and any retrain (WS3). **Decided so far:** tenant mapping (§2.2 —
`tenant_id` = `public.clients.id`, via `client_members`; RLS policies in
`0006_operator_v4.sql`) and the §2.1 cron/lease design (WS1 PR 1b applied the recommended
Vercel Cron + `CRON_SECRET` signed endpoint and the atomic `operator_acquire_lease` RPC;
operator sign-off on the 60 s `maxDuration` setting is still pending).

---

## 2. Cross-cutting decisions (apply to every workstream)

### 2.1 Serverless budget (assumption to confirm)

**Assumed limit: 60 seconds wall-clock per Node.js function invocation** (a conservative reading of
the default/maximum for Vercel Node functions; configure `maxDuration` explicitly). Every route
must finish inside it. `/api/operator/tick` therefore:

- takes a bounded batch (default 10 due schedules, configurable `limit`),
- acquires a lease row per schedule (`lease_owner`, `lease_until`) atomically via the
  service-role `operator_acquire_lease` RPC, whose insert is idempotent on
  `(tenant_id, property_id, batch_id)`,
- crawls each claimed target at most once per tick, and stops claiming new work when the
  monotonic time budget (default 55 s) is spent (the "one stage/target" sketch was too small to
  satisfy the 10-due-schedules acceptance test),
- never uses `setInterval`, never leaves a write as `void db…`/`void fetch…`,
- records resumable progress in `operator_runs` (`stage`, `cursor`, `status`) so a timeout resumes
  rather than restarting.

**DECISION APPLIED IN WS1 PR 1b (recommended default, operator sign-off on `maxDuration`
pending):** Vercel Cron (`vercel.json`) with a `CRON_SECRET`-signed
`POST|GET /api/operator/tick`; GitHub Actions cron remains the failover if the team prefers not
to expose a Vercel Cron endpoint. The endpoint fails closed when `CRON_SECRET` is unset.
**Verified during PR 1b CI:** the project is on Vercel **Hobby**, which rejects the recommended
`* * * * *` expression ("Hobby accounts are limited to daily cron jobs"). The committed schedule
is therefore `0 3 * * *`; change it to `* * * * *` when the project is upgraded to Pro.

### 2.2 Tenant and property identity

**DECISION (2026-11-29, operator):** `tenant_id` = `public.clients.id` — the recommended mapping.
Mapped from the verified session `Principal.organizationId` (`platform/types.ts:39-45`) via the
`client_members` membership table (migration `0006_operator_v4.sql`); `property_id` =
`public.properties.id` (exists since `0001_init.sql`), with a check that
`properties.client_id = tenant_id`. The rejected alternative (opaque `organizationId` text key +
`tenant_id uuid` on `properties`) stays documented above as the fallback if the clients table
coupling proves too tight.

Every new table has `tenant_id uuid not null` and `property_id uuid not null`, a composite index
on both, and an RLS policy of the form
`using (tenant_id = (current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id')::uuid
and exists (select 1 from properties p where p.id = property_id and p.client_id = tenant_id))`.
Application code uses a **JWT-scoped client** for reads/writes and additionally passes both ids
in every query; the service-role client is restricted to admin migrations/backfills and never
used in request paths. `operator_events` is append-only: only `insert` is granted to the app role.

### 2.3 Approval and grounding invariants

- Human approval default: `DEFAULT_AUTOPILOT_POLICY` stays `{ enabled: false, maxRisk: "low" }`.
  An autopilot mutation is eligible only if (a) the per-property policy is explicitly enabled,
  (b) risk ≤ `low`, (c) `action !== "manual_review"`, and (d) an approval row with decision
  `auto_approved` and a policy snapshot exists. Manual `approved` decisions carry `decided_by`,
  `decided_at`, and a comment.
- Every deploy writes a rollback snapshot first; `POST /api/operator/deployments/:id/rollback`
  is a single call that restores the exact snapshot by `snapshot_id`.
- No invented amenities, prices, ratings, traffic or citations. A citation number is rendered
  only when a real provider response exists; otherwise the UI says **"not measured"**. The
  existing honesty rules in `docs/OUTCOMES.md` and `src/core/outcomes/measure.ts` are reused,
  not reimplemented.
- Reject/edit captures a training triple `(proposal, edited proposal, reason)` through the
  existing gated path (`docs/BRAIN.md` → `POST /api/training-triples`, `src/components/TrainingCaptureCard.tsx`,
  `src/lib/training-capture.ts`), tier `raw`, `provenance: "estimated"`, `humanReviewed: false`.
  Nothing is auto-trained; export still requires `reviewed`/`gold` and the 2,000-pair gate.

### 2.4 Licence and client-data boundary

- `ml/sources.yaml` remains the single source of truth; `npm run train:validate` is the gate.
- The frozen v1 golden set stays byte-identical. It contains client data (`thenines.com`) and
  must remain **internal**; it is never copied into benchmark/eval files that ship publicly.
- Public-facing eval/benchmark data must exclude `commoncrawl` text and any case matching a
  client by name, domain, `domainHash`, address or phone from `src/data/trained-properties.json`
  and the property store.

---

## 3. Workstream 1 — SEO Operator loop

### What already exists

| Concern | Files |
|---|---|
| Interfaces + in-memory implementations | `healing/{types,scheduler,approval,rollback-store,pipeline,events,triage,jsonld-linter,micro-crawler}.ts` |
| Full run orchestration | `healing/pipeline.ts:44-219` (scan → synthesize → triage → approval → snapshot → deploy → verify → rollback) |
| AI patch generation/validation | `ai/orchestrator.ts`, `ai/patch/{synthesizer,validator,schema}.ts` |
| CMS writes + rollback primitives | `cms/deploy.ts`, `cms/{wordpress,webflow,shopify,custom}/connector.ts`, `cms/vault.ts`, `cms/credentials.ts`, `cms/factory.ts` |
| Platform HTTP surface / RBAC / audit | `platform/gateway.ts`, `platform/{rbac,audit-log,history,durable,worker}.ts`, `src/app/api/platform/[...path]/route.ts` |
| Outcome measurement | `src/core/outcomes/{types,record,measure,windows,store,index}.ts` |
| Operator UI pieces | `src/components/{OperatorConsole,AutoPilotModal}.tsx`, `src/components/pages/TasksPageClient.tsx` |
| Email path | `src/components/ClientEmailDispatcher.tsx` → `/api/client-email` (`src/app/api/client-email/`) |
| Supabase client + migrations | `src/lib/supabase.ts`, `supabase/migrations/000{1,2,3,4,5}_*.sql` |

### Gap

1. All state is per-instance memory/NDJSON; there are no `operator_*` tables, no RLS policies,
   no lease, no `/api/operator/tick`, and no Vercel Cron.
2. `runHealingPipeline()` rolls back on failed verification but **does not open a new issue**;
   the result is only `rolled_back` + an alert event (`healing/pipeline.ts:188-192,296-336`).
3. The scheduler/approval/rollback factories are not injectable from Supabase in the Next app;
   the gateway constructs them itself (`platform/gateway.ts:245-252`).
4. Outcome changes are JSONL with optional `tenantId` and no `property_id` (`src/core/outcomes/store.ts`).
5. "Learn" is not wired: rejection/edit does not produce a training triple.
6. No per-property Operator page, diff-view inbox, deployment history/rollback button, outcome
   chart, or pending-approval digest.
7. ~~Risk-tier tables disagree~~ **Fixed in PR #0 follow-up** — validator now imports the single
   table from `healing/triage.ts` (see §1).

### Proposed data model (migration `supabase/migrations/0006_operator_v4.sql`)

All tables: `id uuid pk default gen_random_uuid()`, `tenant_id uuid not null`,
`property_id uuid not null`, `created_at/updated_at timestamptz`, composite index
`(tenant_id, property_id, created_at desc)`, RLS enabled + policies (§2.2).

| Table | Key columns |
|---|---|
| `operator_schedules` | `cron text not null`, `preset text`, `enabled bool default false`, `autopilot_policy jsonb not null default '{"enabled":false,"maxRisk":"low"}'`, `last_run_at`, `lease_owner`, `lease_until`, `unique (tenant_id, property_id, preset)` |
| `operator_runs` | `schedule_id`, `status` (`queued\|scanning\|triaging\|drafting\|awaiting_approval\|deploying\|verifying\|measuring\|completed\|failed`), `stage`, `cursor jsonb`, `batch_id`, `lease_owner`, `lease_until`, `started_at`, `finished_at`, `error` |
| `healing_issues` | `run_id`, `issue_key`, `category`, `risk`, `status` (`open\|fixed\|reopened\|dismissed`), `evidence jsonb`, `first_seen_at`, `resolved_at` |
| `fix_proposals` | `run_id`, `issue_id`, `patch_id`, `diff jsonb`, `risk`, `rationale`, `evidence_urls text[]`, `status` (`draft\|pending\|approved\|rejected\|edited`), `human_edited bool` |
| `approvals` | `proposal_id`, `decision` (`pending\|approved\|rejected\|edited`), `decided_by`, `decided_at`, `comment`, `edited_diff jsonb`, `policy_snapshot jsonb` |
| `rollback_snapshots` | `patch_id`, `target_url`, `platform`, `version int`, `snapshot jsonb`, `reason`, `unique (tenant_id, property_id, target_url, version)` — backs `RollbackStore` |
| `deployments` | `approval_id`, `cms_target`, `snapshot_id`, `status` (`queued\|deployed\|failed\|rolled_back`), `applied int`, `errors jsonb`, `deployed_at` |
| `deployment_outcomes` | `deployment_id`, `change_id`, `outcome_id`, `before_window jsonb`, `after_window jsonb`, `measured_at` — the outcome-window link; adapters add `tenant_id`/`property_id` to `ChangeEvent`/`OutcomeRecord` without changing the pure functions |
| `operator_events` | `run_id`, `type`, `level`, `message`, `actor`, `at`, `data jsonb`; **append-only** (no update/delete grant) |

Interfaces stay unchanged. Add `createSupabaseScanScheduler`, `createSupabaseApprovalQueue`,
`createSupabaseRollbackStore`, and a Supabase `HealingEventBus` behind the existing interfaces;
move the `Map` versions to `tests/helpers/` (keep production barrels free of mutable module state).

### Risks

- Lease bugs → duplicate deploys. Mitigate with a DB-level unique constraint per due minute and
  an idempotency key on `operator_runs` / `deployments`.
- Service-role RLS bypass → cross-tenant reads. Mitigate with JWT-scoped client + repository
  filters + a two-tenant test.
- Snapshot restore must be exact (field-for-field equality), including failed-verify rollback.
- Existing `platform/runtime.ts` singleton must not be reused as the v4 store; it would reintroduce
  per-instance state.
- Vercel timeout during a crawl → partial run. Mitigate with stage-level resumability.
- Email digest must not leak another tenant's approvals.

### Acceptance test (e2e, fake CMS adapter)

Two tenants run in parallel through
`watch → detect → triage → draft fix → approve → deploy → re-verify → measure → learn`:

1. Tenant A cannot read or approve tenant B's schedule/issue/proposal/approval/deployment/event
   rows through either the repository or the HTTP API (assert 404/empty, not 403-with-data).
2. Rollback restores the exact snapshot: deep-equality of all fields after one rollback call.
3. A failed re-verification marks the deployment `failed`, rolls back, and opens a **new**
   `healing_issue` linked to the same property; it never reports success.
4. Reject/edit writes one training triple with tier `raw`, `humanReviewed: false`.
5. Overlapping `/api/operator/tick` calls with the same `batch_id` produce exactly one run per
   due schedule.
6. Every route completes under the assumed 60 s budget with 10 due schedules.

### How to turn it on (per property)

1. Apply migration `0006_operator_v4.sql` and set `SUPABASE_URL`, a JWT-scoped Supabase key,
   `PLATFORM_SESSION_SECRET`, `CMS_VAULT_KEY`, and `CRON_SECRET`.
2. Add the Vercel Cron entry in `vercel.json` for `POST /api/operator/tick`.
3. Open the property's **Operator** page → toggle **On** → pick a cron preset → leave autopilot
   **Off** (low-risk-only opt-in is explicit).
4. Approve proposals in the inbox; one-click rollback from deployment history.
5. Turn on the email digest with the existing client-email provider configuration.

### PR series / docs

- PR 1a: migration + Supabase adapters + tenant-isolation tests (no UI).
- PR 1b: `/api/operator/tick` + lease + resumable stages + cron config.
- PR 1c: pipeline wiring, failed-verify issue creation, training-capture-on-reject
  (`v4/1c-operator-pipeline`: async adapters + durable runtime, `healing_issues`
  open/reopen on failed verify, one raw training triple per reject/edit, tenant-
  scoped JSONL training API, two-tenant e2e test).
- PR 1d: Operator UI + digest — tenant-scoped API (`/api/operator/state`,
  `/api/operator/schedules`, `/api/operator/deployments/:id/rollback`,
  `/api/operator/digest`, `/api/operator/properties`), `0007_operator_digest.sql`,
  exact-snapshot one-click rollback, compose-only digest, and the `/operator`
  console wired to those routes.
- Update `docs/SELF_HEALING_PIPELINE.md`, `docs/OUTCOMES.md`, `docs/PLATFORM_RUNTIME.md`,
  `CHANGELOG.md`; remove/replace `platform/worker.ts` `setInterval` path for production.

---

## 4. Workstream 2 — Multilingual SEO (en / bn / Banglish, N-language design)

### What already exists

- `src/engine/pixelCalculator.ts` — measured Latin width table, 580 px title / 920 px meta limits.
- `rules/types.ts:102-124` — `PageSnapshot` has `language: string | null` but **no hreflang list**.
- `shared/ts/training-capture.ts` (corrected path — the ADR draft said
  `chrome-extension/src/content/training-capture.ts`) and `rules/html-snapshot.ts` — extraction
  surfaces where `hreflang` alternates are read. PR 2a now carries them into the normalized
  `PageSnapshot` as optional `hreflangAlternates` / `contentLanguage` fields.
- `src/components/ContentStudio.tsx`, `src/components/pages/KeywordMatrixClient.tsx`,
  `templates/` and `src/packs/` — where localized title/meta/schema generation plugs in.
- `ai/router.ts`, `ai/types.ts` (`TaskKind`), `ml/eval/golden_v2/` — where a new
  `metadata_generation_bn` task must be gated.

### Gap

No language detector, no Banglish heuristic, no Bengali glyph widths, no hreflang validator,
no `inLanguage`/localized `name`/`description` checks, no mixed-language title detection,
no generator variants, and no BN eval split.

### Proposed data model

No new persisted tables in WS2. Extend the pure contracts:

- `PageSnapshot` gains optional `hreflangAlternates?: Array<{ lang: string; href: string }>` and
  `contentLanguage?: string | null` (optional so existing callers/SSOT consumers stay valid).
- New `src/core/i18n-seo/types.ts`: `DetectedLanguage { language: BCP47 tag; script: "latin"|"bengali"|"mixed"; confidence: number; evidence: string[] }`,
  `HreflangIssue { code; severity; url; lang; detail }`, `LanguageVariant { en?, bn?, banglish? }`.
- `src/engine/bengali-widths.generated.ts` — generated table (commit table **and** generator
  script `scripts/generate-bengali-widths.ts` using canvas `measureText` with the Google SERP bn
  font stack); `pixelCalculator.ts` uses it by script, never guessed widths.
- New eval split `ml/eval/golden_v2/bn/` with ≥30 human-reviewed bn/Banglish cases; candidates
  are `humanReviewed: false` until the operator reviews them.

### Risks

- Fake pixel widths. Mitigate by measuring in a script and committing generated output plus a
  test that recomputes a sample under a fixed font stack.
- Banglish heuristic false positives (e.g. English words in Bengali script). Require explicit
  evidence tokens and confidence; never auto-publish translations.
- hreflang reciprocity needs the cluster, not one page. Test with fixture clusters including
  `x-default`, self-reference, invalid BCP-47, canonical/hreflang conflicts.
- Tier 1 AI path must fall back to deterministic templates when unavailable, and must not widen
  the adapter allow-list without golden tests.

### Acceptance test

- Detection unit tests: `en`, `bn`, `Banglish`, `mixed` (Unicode range U+0980–U+09FF + romanised
  heuristics), plus `html lang` / `Content-Language` / `hreflang` precedence.
- Hreflang fixture tests: reciprocity, `x-default`, self-reference, BCP-47, canonical conflicts.
- Pixel budget tests on real Bengali strings (table round-trip; no default-width guesses).
- A hotel-pack example with an `en` + `bn` hreflang cluster, localized `inLanguage`, `name`,
  `description`, and mixed-language title detection.
- Optional `metadata_generation_bn` router task is covered by ≥30 reviewed cases; absent AI →
  deterministic output.

### How to turn it on

1. Merge the width table and detectors; audits report hreflang issues by default (read-only).
2. In the Meta/Schema tool, enable **Show language variants**; the operator picks `en`/`bn`/
   `banglish` per field. Nothing publishes automatically.
3. AI BN generation is opt-in per property and only after the BN eval split passes.

### PR series / docs

- PR 2a: detectors + hreflang validator + fixtures.
- PR 2b: measured Bengali widths + pixel budget.
- PR 2c: generators/UI + BN eval split + optional router task.
- Update `docs/ARCHITECTURE.md`, `docs/PACKS.md`, `CHANGELOG.md`.

---

## 5. Workstream 3 — Upgrade the model, not the count (data-gated)

### What already exists

- `ml/eval/golden/` (frozen 52), `ml/eval/golden_v2/` (empty), `scripts/check-golden-v2.ts`,
  `ml/eval/propose_golden_v2.py` (emits `humanReviewed: false` candidates to gitignored
  `data/build/`, checks train/golden host and hash leakage in the proposer).
- `docs/ml/{DATA_CARD,DECISIONS,PROGRESS}.md`, `ml/registry.py`, `data/models/model_registry.json`,
  `ml/train/config.py`, `ml/train/{sft,dpo,evaluate}.py`, `ml/eval/run_eval.py`.
- Canary mechanism: `src/core/ai/adapter-mode.ts` (`off|shadow|canary|on`,
  `AI_ADAPTER_CANARY_PCT`, deterministic `computeCanaryBucket`) and `src/core/claude.ts:417-421`.
- Tier 2 routing: `ai/router.ts:26-31`, actual task allow-list in `src/core/claude.ts:371-374`.

### Gap / precondition

1. **Stop condition:** golden_v2 is empty. `propose_golden_v2.py --in <held-out>` needs a
   held-out input file that does not exist in the repo; 75+75 reviewed cases cannot be
   manufactured here. Report progress only; never set `humanReviewed: true`.
2. ✅ **Fixed in PR #0 follow-up:** `scripts/check-golden-v2.ts` now enforces the v1-golden
   host/hash exclusion required by its README.
3. ✅ PR 3b added `docs/ml/ADAPTER_LIMIT_REPORT.md`; it is currently `STOP` with
   no measured per-task comparison. **Do not proceed past this report unless the
   adapter is demonstrably the bottleneck on named tasks.**
4. ✅ Identity/licence verified for six Qwen3.5 repos in
   `docs/ml/WS3_EXPERIMENT_PREP.md` (2026-11-29); the exact training base is still
   unpinned and no score follows from the card check.
5. `routeTask()` is no longer an allow-list leak (§1 #6 — fixed in PR #0 follow-up), but it is
   still not the serving gate; WS3 must not "move" tasks by editing only the router —
   `src/core/claude.ts`, registry `readyTasks` (D-036), and validator fallback must agree.

### Proposed data model

No new application tables. Artifacts:

- `ml/eval/golden_v2/cases.jsonl` (reviewed rows only, schema from `schemas/ml-example.ts`).
- `data/build/golden-v2-candidates.jsonl` (gitignored, unreviewed) and a review queue artifact
  with `reviewedBy`, `note`, `reviewedAt`.
- `docs/ml/ADAPTER_LIMIT_REPORT.md`: per task, rows for deterministic / v1 adapter / frontier with
  n, score, 95% CI, template version, golden hashes, model/licence manifest, git sha.
- `ml/registry.py` run entries: experiment id, base id + licence, seeds, data hash, golden hash,
  eval report hash, canary %, latency/cost per request.

### Risks

- Fabricated labels or premature promotion → hard gate: operator review, frozen v1 hash
  unchanged, `--strict` v2 pass, no >1 pt regression, grounding/jsonld_valid 100%.
- Domain leakage between train and v2 → add v1-golden host/hash check and rerun on every
  train-file change.
- Licence drift on a new base → resolve exact repo id and verify its card before any GPU run;
  no new model families, no non-allow-listed bases.
- Tier 2 → adapter move could hallucinate citations → validator failure automatically falls back
  to frontier and increments a gate counter.

### Acceptance test

- `python3 ml/eval/propose_golden_v2.py --in <held-out> --train-file <sft-v2>` produces only
  unreviewed candidates; operator promotes a subset; `npx tsx scripts/check-golden-v2.ts --strict --train-file data/build/sft-v2.jsonl` passes at 75/75.
- `npm run ml:golden:check` still passes with the unchanged frozen hash.
- `ADAPTER_LIMIT_REPORT.md` sourced from `ml/eval/run_eval.py` outputs; a check without inputs
  is `skipped`, never `passed`.
- Experiment A/B promotion requires all gates above plus reported latency and cost; registry
  contains every run; data card and model card updated.

### How to turn it on

1. Operator reviews and promotes golden_v2 cases; only then is the strict gate green.
2. Experiment A is a dry-run + separate GPU run with the same seeds/data; no traffic impact.
3. Experiment B starts in `shadow`, then a small `canary` %, with automatic frontier fallback;
   promotion changes `readyTasks` via `ml.serve.register` only.

### PR series / docs

- PR 3a: golden_v2 review queue + progress report (may end at "blocked on review"; the leakage
  check landed in PR #0 follow-up).
- PR 3b: adapter-limit evidence report (stop if it does not justify a change).
- PR 3c: Experiment A (Qwen3.5) behind gates; prep checklist in
  `docs/ml/WS3_EXPERIMENT_PREP.md`.
- PR 3d: Experiment B (Tier 2 canary) behind gates; same prep checklist and
  operator sign-off apply.
- Update `docs/ml/DATA_CARD.md` (including the stale source-count table), model card, `CHANGELOG.md`.

---

## 6. Workstream 4 — Open hotel-SEO benchmark (prepare only; no publish)

### What already exists

- Golden v1 source/licence metadata in `ml/eval/golden/cases.jsonl` and `ml/sources.yaml`;
  `THIRD_PARTY_NOTICES.md`, `docs/ATTRIBUTION.md`.
- Client exclusion list `src/data/trained-properties.json` (311 properties, includes The Nines).
- Eval checks in `ml/eval/run_eval.py` (`jsonld_valid`, `grounding`, `title_budget`,
  `invented_metrics`, …) and `healing/jsonld-linter.ts`, `src/engine/pixelCalculator.ts`.
- No `benchmark/` directory exists yet.

### Gap

No build/filter script, manifest, licence-separated datasets, harness, results schema,
leaderboard, dataset card, or release checklist.

### Proposed data model / layout

Recommended layout (see OPEN DECISION below on repo split):

```
benchmark/
  cases.own.jsonl              # repo-synthetic + wikidata (Own / CC0), after client scrub
  cases.cc-by-4.jsonl          # google-search-central, attribution required
  cases.cc-by-sa-3.jsonl       # schemaorg subset, shipped under CC BY-SA 3.0, separate file
  excluded.jsonl               # {caseId, reason, matchedField}
  manifest.json                # per-case {id, task, source, licence, attribution, sha256}
  results.schema.json
  README.md  DATASET_CARD.md  LICENSE-code-MIT  LICENSE-data-*
scripts/build-benchmark.ts     # --check mode fails CI on any violation
```

Per-case manifest fields: `id`, `task`, `source`, `licence`, `attribution` (URL text for
CC BY 4.0), `sha256`, `humanReviewed: true`, `reviewedBy`, `note`.

### Risks / exclusions

- **Exclude all 14 `commoncrawl` cases** (page text is owners' copyright).
- **Exclude any client match** by normalized name, domain, `domainHash`, address and phone against
  `src/data/trained-properties.json` and the property store. This catches the
  `thenines.com` cases in **both** `repo-synthetic` and `commoncrawl` (§1 #10); rewriting them
  with fictional entities is preferable to dropping only the clearly client-named ones.
- CC BY-SA subset stays in its own file with its own licence; never mix it into the MIT code
  bundle or the other data files.
- Re-exporting the frozen v1 file is forbidden; the build script reads it but writes new files.
- No publish until the operator signs off.

### Acceptance test

- `npx tsx scripts/build-benchmark.ts --check` reports **0 commoncrawl rows** and **0 client
  matches**, and fails on any non-redistributable licence or unreviewed row; CI runs this.
- Harness runs end-to-end with the deterministic baseline and one configured provider via
  `npx seo-bench run --model <provider>` and `python3 -m seo_bench run --model <provider>`,
  emitting the same results schema (jsonld_valid, grounding, pixel_budget, schema required fields).
- Leaderboard markdown is generated from results files; README documents tasks, metrics and
  submission rules; DATASET_CARD documents sources, licences, biases and exclusions.
- Release PR contains a publish checklist and **no publish action**.

### How to turn it on / OPEN DECISION (publish/repo)

Recommendation: keep `benchmark/` in this repo for the release PR, then split into a separate
`seo-hotel-bench` repo at publish time so code (MIT) and CC BY-SA data have an unambiguous
boundary and client-data scans run on both repos. **Operator decides repo location and publish.**

### PR series / docs

- PR 4a: build script + manifest + CI `--check` + exclusion report.
- PR 4b: harness (TS CLI + Python equivalent) + results schema + leaderboard.
- PR 4c: docs, licence files, release checklist (no publish).
- Update `CHANGELOG.md`, `THIRD_PARTY_NOTICES.md`, `docs/ATTRIBUTION.md`.

---

## 7. Gate matrix for the whole roadmap

| Workstream | Blocking gate before merge |
|---|---|
| 0 (this ADR) | Operator review of §1 corrections and §2 open decisions. |
| 1 | Full gate above; two-tenant isolation e2e; exact rollback; failed-verify opens issue; `pytest tests/python` if ML files change. |
| 2 | Full gate above; BN eval fixtures; measured width table with generator. |
| 3 | `train:validate` + `ml:golden:check` + strict golden_v2; stop if evidence report does not justify a model change; report latency/cost. |
| 4 | `build-benchmark --check` = 0 client matches, 0 commoncrawl; end-to-end baseline + one provider; operator publish decision. |

---

## 8. Consequences

- Accepted: more code and migrations, slower WS1, explicit operator decisions at three points
  (tenant mapping/cron, golden_v2 promotion, benchmark publish/repo).
- Avoided: cross-tenant writes, duplicate cron deploys, unverifiable "impact" numbers, client
  data in public benchmarks, licence contamination, unmeasured model promotion.
- `docs/SELF_HEALING_PIPELINE.md` and `docs/CMS_INTEGRATIONS.md` "Remaining" sections are the
  authoritative backlog that WS1 closes; their in-memory/worker caveats are superseded by this ADR.
