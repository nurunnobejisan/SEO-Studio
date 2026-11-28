# Live-test fix log

Branch: `fix/live-test-19` (created from `origin/main`, commit `3d21742`).
No force pushes and no changes to `main`.

## Baseline (before any fix)

`npm run typecheck`, `npm test`, `python3 -m pytest tests/python -q` all pass on
`origin/main` in this environment. `npm run lint`, `npm run test:ts`,
`npm run test:seo` and `npm run build` are recorded per item below.

Pre-existing issues found while checking item #1 (left unchanged, unrelated to
this task):

- `supabase/migrations/` has no `daily_sessions` table although
  `src/lib/daily-session/store.ts` uses one when Supabase is configured.
- `ai_training_rules.id` is a `uuid` column while seed ids such as
  `seed-grounded-facts` are non-UUID strings.

## #1 + #4 — durable crawl storage and an honest pipeline

- Production now refuses the in-memory crawl/property/task-run stores unless
  `ALLOW_EPHEMERAL_STORAGE=true`; `StorageNotConfiguredError` maps to HTTP 503.
- `GET /api/tasks/site-crawl/runs` reports `storage.persistent` / `label`.
- Migration `0006_durable_storage_indexes.sql` is additive; `0002` and `0003`
  were verified against every column read/written by the stores (no missing
  columns). Old migrations were not edited.
- AutoPilot step 1 now ends in `error` on any crawl failure, has an iteration
  cap, and stops steps 2–7 on `storage_not_configured`; percent counts terminal
  steps.
- Keyword Matrix shows the "Data is not saved — connect Supabase (free)"
  warning only when the descriptor says storage is ephemeral.
- Tests: `tests/durable-storage.test.ts` (production 503, durable step from a
  fresh module instance, SQL/TypeScript column parity) and
  `tests/autopilot-storage-failure.test.ts` (error state, cap, percent).
- Manual/live verification and full check results: pending until the branch is
  complete; this file is updated before the PR is opened.
