# Self-Healing & Automated Fixing Pipeline — Implementation Notes (Phase 4)

Implements **Phase 4** of [`ROADMAP_UNIVERSAL_AUDIT_AND_CMS_AUTOFIX.md`](./ROADMAP_UNIVERSAL_AUDIT_AND_CMS_AUTOFIX.md):
the closed loop that turns an audit into a verified, safely-rolled-back fix.

```
┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌────────────┐
│ 1. Scan &  │──▶│ 2. Triage &│──▶│ 3. Staging │──▶│ 4. Atomic  │──▶│ 5. Post-Fix│──▶│ 6. Rollback│
│   Detect   │   │ Synthesize │   │ & Approval │   │ CMS Deploy │   │   Verify   │   │ (if failed)│
└────────────┘   └────────────┘   └────────────┘   └────────────┘   └────────────┘   └────────────┘
```

The layer **composes** the earlier phases rather than replacing them: it runs the
Phase 1 audit engine, the Phase 2 AI patch generator and the Phase 3 CMS
connectors, then adds triage, an approval gate, a versioned rollback store,
micro-crawler verification and an operator event log. Nothing in Hotel Mode or
the existing exporters changes.

## Layout

```
healing/
├── index.ts           # public barrel
├── types.ts           # triage / approval / snapshot / verification / event contracts
├── triage.ts          # issue + patch risk classification (roadmap step 2)
├── approval.ts        # Auto-Pilot policy, approval gate + queue (step 3)
├── rollback-store.ts  # versioned pre-change snapshots (step 4/6)
├── jsonld-linter.ts   # structured-data validation
├── micro-crawler.ts   # live DOM fetch + expectation checks (step 5)
├── events.ts          # HealingEventBus feeding the operator dashboard
├── scheduler.ts       # cron / webhook / manual scan triggers (step 1)
└── pipeline.ts        # runHealingPipeline orchestrator
```

## One run, end to end

```ts
import { runHealingPipeline } from "./healing/index.ts";

const result = await runHealingPipeline({
  report,                 // Phase 1 AuditReport
  connector,              // Phase 3 CmsConnector bound to a credential + target
  policy: { enabled: true, maxRisk: "low" },
  fetchImpl: fetch,       // injectable for tests/edge
});

result.status;              // "deployed" | "rolled_back" | "queued" | "failed"
result.approval.status;     // "pending" | "auto_approved" | "approved" | "rejected"
result.verification;        // live HTTP / DOM / JSON-LD report
result.snapshotId;          // id in the rollback store
result.events;              // timeline for the side-panel dashboard
```

## 1 · Continuous / scheduled scan (`scheduler.ts`)

- `createScanScheduler()` holds cron schedules and a job queue.
- Triggers: `takeDue()` (cron), `onCmsPublish()` (CMS webhook), `manual()` (extension UI).
- `matchesCron()` is a dependency-free 5-field matcher supporting `*`, lists,
  ranges and steps; a schedule fires at most once per minute.

## 2 · Triage & synthesis (`triage.ts`)

Operational risk follows the roadmap exactly:

| Tier | Examples |
| --- | --- |
| **Low** | missing image alt text, missing meta descriptions, missing basic JSON-LD |
| **Medium** | title tag changes, H1 changes, internal link edits |
| **High** | canonical changes, redirects, main body-copy edits, `meta_robots` |

Per-mutation risk is the **most conservative** of the roadmap field tier and the
tier the AI layer assigned, so a model can never downgrade a canonical edit to
auto-apply. A patch is `autoDeployable` only when every deployable mutation is
low risk and none needs manual review.

## 3 · Approval gate & Auto-Pilot (`approval.ts`)

- **Auto-Pilot off (default)** → every patch is `pending` in the queue; the CMS is
  never written.
- **Auto-Pilot on** → mutations at or below `maxRisk` are `auto_approved`; higher
  ones stay queued. `manual_review` mutations are never deployed.
- Operators can `decide(id, "approved" | "rejected", note)` on queued requests.

## 4 · Atomic deploy + versioned rollback (`pipeline.ts`, `rollback-store.ts`)

Before any write the connector's `readSnapshot()` is persisted with a
monotonically increasing **version per target URL**. On apply failure, a thrown
error, or a failed live verification, the snapshot is restored and the run is
marked `rolled_back` with an operator alert.

## 5 · Post-fix verification (`micro-crawler.ts`, `jsonld-linter.ts`)

Within seconds of deployment the live public URL is fetched and checked for:

- HTTP 200,
- the target DOM values (title, meta description, canonical, OG/Twitter, H1, viewport) matching the approved patch,
- injected JSON-LD parsing **and** passing the structured-data linter
  (`Organization` needs `name`, `Product` needs `name` + `offers`, `LocalBusiness`
  /`Hotel` need `name` + `address`, …).

Only fields the crawler can actually read back are asserted, so alt-text and
schema-only fixes don't produce false failures.

### Connector-aware verification

A connector can override how its deploy is verified through `verificationMode`:

- `"live-dom"` (default) — fetch the public URL and compare the rendered DOM /
  JSON-LD, as described above.
- `"connector"` — the fix is applied **client-side** (the universal runtime
  connector serves a patch config the browser applies), so the server HTML never
  changes. A DOM comparison would always fail; the pipeline defers to the
  connector's own `verify()` instead.

A connector may also implement `supportsField(field)`. Fields the connector
cannot express are filtered out of the deploy before it runs, so the run reports
`queued` (nothing auto-applied) rather than deploying a partial patch and
rolling back.

> The roadmap mentions a ~15s settle delay; `settleMs` defaults to 0 and is
> injectable (`sleep`) so tests run instantly and production can wait for caches.

## 6 · Rollback (`pipeline.ts`)

Restores the most recent snapshot for the target and emits `rolled_back` +
`alert` events, both of which surface in `HealingEventBus.alerts()` for the
dashboard.

## Contracts

- `schemas/healing-run.schema.json` — the `HealingRunResult` payload.

## Tests

`tests/healing-pipeline.test.ts` (Vitest, **31 tests**) covers cron matching and
schedule queueing, field/issue/patch triage, the Auto-Pilot approval gate and
queue decisions, rollback-store versioning, the JSON-LD linter, micro-crawler
verification (match, mismatch, HTTP error, network error), the event bus, the
scan scheduler, connector-aware deployment (runtime connector mode, unsupported
fields deferred), and the full pipeline (queued with no write, deploy→verify,
JSON-LD verification, rollback on DOM mismatch, rollback on CMS rejection,
early failure on snapshot error, injected bus/store).

```bash
npx vitest run tests/healing-pipeline.test.ts tests/cms-integration.test.ts tests/ai-seo-brain.test.ts tests/universal-mode.test.ts
# 101 passed
```

## How to turn it on (v4 WS1)

1. Apply `supabase/migrations/0006_operator_v4.sql`. It creates the tenant-scoped
   operator tables, RLS policies, and the service-role-only atomic lease RPC.
2. Map the signed-in principal's `organizationId` to a tenant by inserting a
   `client_members` row (`organization_id` → `client_id`); mint a JWT carrying
   that `client_id` as the `tenant_id` claim. Every app-facing query must also
   filter by `property_id` and verify `properties.client_id = tenant_id`.
3. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` and
   `PLATFORM_SESSION_SECRET` in the deployment. Generate the secrets with
   `openssl rand -hex 32`. `CRON_SECRET` is sent by Vercel Cron as a bearer token;
   `/api/operator/tick` returns 503 when it is unset.
4. Deploy with `vercel.json` (cron `0 3 * * *` → `/api/operator/tick` on the
   current **Hobby** plan; Vercel rejects per-minute crons on Hobby, so after
   upgrading to Pro change the expression to `* * * * *` for minute-level ticks).
   Callers may optionally POST `{ "batchId": "...", "limit": 10 }`; they cannot
   choose a tenant or property. Register a CMS connector for each target URL.
5. Leave autopilot off. Only opt in per property via the schedule's
   `autopilot_policy` (`{ "enabled": true, "maxRisk": "low" }`) after operator
   approval; the default is `{ "enabled": false, "maxRisk": "low" }`.
6. Route human review through `POST /api/operator/approvals/:id/decide` with a
   signed-in principal and `{ "propertyId", "decision": "approved"|"rejected"|"edited",
   "note"?, "editedDiff"? }`. The property is verified against `client_members`;
   client-supplied tenant ids are ignored. Reject/edit appends exactly one raw,
   `provenance: "estimated"`, `humanReviewed: false` training triple — no training
   happens automatically.
7. Read operator state with `GET /api/operator/state?propertyId=<uuid>`, configure
   schedules with `POST /api/operator/schedules`, and roll back a deployment with
   `POST /api/operator/deployments/:id/rollback` (`{ "propertyId" }`). All three
   verify the property through `client_members`; a foreign tenant gets 404.
8. Save digest preferences with `POST /api/operator/digest` (`{ "propertyId",
   "enabled", "recipients" }`) and preview with `GET /api/operator/digest?propertyId=…`.
   Delivery is side-effect free: the response contains a preview plus Gmail `mailto:`
   compose links, matching the existing client-email flow. No server sends mail.
9. Open `/operator` to do all of the above from the UI. The property picker is
   restricted to the signed-in principal's `client_members` tenants; the page
   holds no tenant state of its own and reloads everything from the scoped API.

### PR 1b — signed tick, lease and resumable stages

`POST|GET /api/operator/tick` is authenticated with a timing-safe
`Authorization: Bearer <CRON_SECRET>` comparison (Vercel Cron uses GET).
`runOperatorTick()` in `healing/operator-tick.ts` is framework-agnostic:

1. `TickStore.dueSchedules()` enumerates enabled schedules — the single
   cross-tenant read, reserved for this signed system path.
2. Each schedule is matched against its own 5-field cron and minute bucket.
3. `operator_acquire_lease` atomically claims the schedule and inserts the run.
   The unique `(tenant_id, property_id, batch_id)` key means overlapping ticks
   with the same batch create exactly one run.
4. The run advances through `scan → triage → draft → deploy → verify → done`,
   recording a `cursor` so a timed-out run is inspectable and resumable.
5. A monotonic budget (default 55 s) stops claiming new work; with the default
   limit of 10, ten due schedules complete within the assumed 60 s Vercel limit.
   Leases are released in `finally` and all writes are awaited — no
   `setInterval`, no unawaited promises in the route.

Failures leave `last_run_at` unset so the schedule stays due for retry, while the
derived batch key prevents a duplicate run for that minute. Tests in
`tests/operator-tick.test.ts` cover auth, body scoping, overlap idempotency, the
10-schedule budget, stage persistence and failure handling.

### PR 1c — durable pipeline wiring, failed-verify issues and learning

`src/lib/operator/runtime.ts` now builds the approval queue, event bus, rollback
store and issue sink from the claimed job's `context.scope` (`tenant_id` +
`property_id` from the schedule row, never from a request body). All adapter
calls are awaited: the pipeline accepts `MaybePromise` adapters, so the same
`runHealingPipeline` works with in-memory stores in tests and Supabase-backed
stores in production. Every emitted event carries the pipeline `runId`, so a
shared durable bus never mixes events between runs; the awaited `onResult` sink
ensures side effects land before the tick records completion.

- **Failed verification** rolls back the exact pre-deploy snapshot and opens (or
  reopens) a `healing_issues` row keyed by `issue_key` derived from the failed
  checks. Evidence records the run id, status, patch id, snapshot id and errors —
  no free text becomes an id, and a failed verification is never reported as a
  success.
- **Reject / edit** records the approval decision and appends exactly one
  training triple per `(tenant, property, proposal, decision)`. Triples are
  `quality: "raw"`, `provenance: "estimated"`, `human_reviewed: false`, PII is
  stripped, and the unique `idempotency_key` makes retries deduplicate. No model
  trains automatically: export still requires the existing review gate and the
  2,000-pair minimum.
- The shared JSONL training API is tenant-scoped on `GET`, `POST` dedupe and
  `review`; a foreign tenant's triple returns 404 and a client-supplied
  `tenantId` is ignored.

`tests/operator-pipeline-wiring.test.ts`, `tests/operator-learning.test.ts`,
`tests/training-triples-isolation.test.ts` and `tests/operator-e2e.test.ts` cover
these paths, including the two-tenant `watch → … → learn` loop.

### PR 1d — Operator UI + digest

**How to turn it on.** Sign in through `/platform` (or set the dev actor cookies
locally with `PLATFORM_DEV_AUTH=1`), then open `/operator` from Settings →
Operator Loop (v4). Pick a property linked to your organization; the picker is
fed by `GET /api/operator/properties`, which derives tenants from
`client_members` and never accepts a tenant id from the browser. The page reads
`GET /api/operator/state`, saves schedules through `POST /api/operator/schedules`,
records approvals/rejections through `POST /api/operator/approvals/:id/decide`,
and rolls back through `POST /api/operator/deployments/:id/rollback`. No client
site is mutated without either a recorded approval decision or an explicitly
confirmed, snapshot-exact rollback.

The authenticated API: `GET /api/operator/state` returns only the caller's
schedules, proposals, issues, events and deployments; `POST /api/operator/schedules`
validates the 5-field cron and keeps autopilot off unless explicitly opted in;
`POST /api/operator/deployments/:id/rollback` restores the exact stored snapshot
through the property's CMS connector, records the rollback once and appends an
audit event (a failed restore never marks success). `0007_operator_digest.sql`
adds per-property, tenant-scoped digest preferences; `GET|POST /api/operator/digest`
builds a digest solely from the same scoped state and returns compose links
without sending anything. `tests/operator-api.test.ts`,
`tests/operator-digest-migration.test.ts` and `tests/operator-ui.test.ts` cover
isolation, exact restore, idempotency, the RLS guard and a tenant-neutral SSR.

### WS1 follow-up — durable deployment ledger

The `deployments` table had readers (Operator UI state, one-call rollback) but no
writer, so it stayed empty in production. `createSupabaseDeploymentRecorder`
(`healing/supabase-adapters.ts`) now writes exactly one tenant/property-scoped row
per healed run, keyed by `idempotency_key = runId`; `src/lib/operator/runtime.ts`
awaits it in `onResult` before the tick completes. Everything is derived from the
claimed job scope — no browser-supplied tenant id. A successful deploy is
`deployed`, a failed re-verification is `failed` (with verification errors, after
the exact snapshot rollback and `healing_issues` write), and a run that never
attempted deployment writes no row. Retries deduplicate. This makes the Operator
deployment list and rollback real, and satisfies ADR §3 acceptance #3. Covered by
`tests/operator-deployment-ledger.test.ts` and the updated two-tenant
`tests/operator-e2e.test.ts`. No new migration is needed: migration `0006` already
defines the table and its RLS policy.

## Earlier Phase 4 items (historical — mostly delivered by WS1)

These predated the v4 roadmap; the parenthetical notes record what actually
shipped so they are not mistaken for outstanding work:

- Host the scheduler worker that drains due jobs and calls `runHealingPipeline`
  (delivered by PR 1b/1c as the signed `/api/operator/tick` + Vercel Cron; the
  long-running `platform/worker.ts start()` remains an alternative).
- Back `RollbackStore` with PostgreSQL/Redis instead of memory (delivered:
  Supabase `rollback_snapshots` with RLS in production).
- Wire the Chrome-extension side panel to `HealingEventBus` and the approval
  queue (still open; the diff is produced by `previewPatchDiff`).
- Surface `HealingRunResult` as a dashboard with before/after diffs, per-run
  timeline and one-click manual rollback (dashboard and one-call rollback shipped
  in PR 1d; before/after diff rendering is still open).
