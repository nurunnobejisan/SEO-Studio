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

## #2 — exact Search Console connection state

- `GET /api/gsc/status` (operator-protected) returns one of
  `missing_credentials`, `invalid_credentials`, `no_access`, `connected`.
- `no_access` includes the service-account email and the exact Search Console
  → Users and permissions action; domain properties are matched before www/bare
  URLs.
- The Search Console page shows an actionable banner with a working
  **Check connection** retry instead of a generic "not connected" message.
- Tests: `tests/gsc-status.test.ts` (all four states, site matching, bearer and
  session authorization).

## #3 — Operator Console runtime status

- Added public, read-only `GET /api/platform/health` →
  `{ ok, version, storage, uptimeMs }`, no auth, still rate-limited.
- Signed-out console now says "Sign in with the operator token to view runtime
  status" with a sign-in button; it never reports the endpoint unreachable
  when no request was made. Full panels stay behind sign-in.
- The header badge uses the public probe for both signed-in and signed-out
  states, and a warning badge reports `storage: memory` (Vercel `/tmp` is
  ephemeral).
- `SETUP_FREE_STACK.md` documents `PLATFORM_OPERATOR_TOKEN` and
  `PLATFORM_SESSION_SECRET` (`openssl rand -hex 32`).
- Tests: `tests/platform-health.test.ts` (200 without a session, no secrets,
  ephemeral storage mapping, signed-out message, warning badge).

## #5 + #6 — A blocked page is never scored

- `runFullWebsiteAudit()` now detects `!offline && (!fetchOk || statusCode === 0
  || statusCode >= 400)` immediately after the live fetch and returns
  `buildBlockedReport()`: `overallScore: null`, every dimension score `null`,
  `aiGeoVisibility: null`, `geoAudit: null`, `issues: []`, `actionPlan: []`, and
  `blocked: { statusCode, reason, server }`. The old path scored empty HTML as
  ~90 because unflagged rule categories default to 100.
- Extended `FullWebsiteAuditReport` and the export Zod schema for nullable
  scores/geo plus `blocked`; no zero is used as a missing-value sentinel.
- Consumers: CSV/HTML/PDF/PPTX writers print "not available" / "Not measured"
  and a blocked banner; Dashboard health card, GEO radar, Audit Overview and
  Issue pages show explicit blocked alerts; the view-model raises a single
  "audit blocked" issue and no fabricated HTTPS/sitemap/title/TTFB findings;
  history/trend points accept `null` as a gap; brain prose and extension parser
  report the blocked reason; `/api/full-audit` mirrors `blocked` at top level.
- Follow-up: exact reason strings from the spec — 403/429 "The site blocked our
  crawler (bot protection / firewall).", 0 "The site could not be reached (DNS,
  timeout or TLS error).", other statuses "The site returned HTTP N." Dashboard
  and /geo alerts name the domain and status ("… blocked our crawler (HTTP 403).
  Scores can't be measured.") and list the three tips (whitelist
  SEO StudioSeoBot/3.0, test the URL directly, use the Chrome extension).
- Tests: `tests/blocked-audit.test.ts` (403, 429, 500, network error, no
  fabricated issues/vitals/exports, 200 still scores) and
  `tests/full-audit-blocked-route.test.ts` (API response shape).

## #7 — Heading audit shows its errors

- `crawlWebsiteHeadings()` only emits "All audited pages exhibit clean…" when at
  least one page was audited and no errors occurred. Zero audited pages now
  report "No pages could be audited — see errors below." (partial failures get
  a counted variant).
- New shared `UnresolvedPagesAlert` lists every `summary.unresolvedErrors`
  string (URL + status) on both `/audit/headings` and `/audit/images`; when zero
  pages were audited the empty heading table is replaced by the alert.
- Tests: `tests/heading-audit-errors.test.ts` (403 → no pass message, alert
  renders each URL, 200 still reports clean, alert hidden with no errors).

## #8 — Crawled Pages lists every crawled URL

- `renderSiteCrawlOutput()` is now async and reads `getCrawlPages(run.id)` from the
  durable crawl store, capping at `run.maxPages`. Each page carries url, status,
  title/length, H1 count, word count and issues; statuses >= 400 get
  `Blocked by site (HTTP N)`.
- `AuditPagesClient` builds rows from `crawlJson.data.pages` (source of truth)
  and merges heading-audit rows by normalized URL only to fill H1/words/issues
  where available, via new `src/lib/crawl-page-rows.ts`. The 200 OK / With issues
  counts come from these rows.
- Tests: `tests/crawled-pages-table.test.ts` (403 + 200 → 2 rows, 403 counted as
  an issue, maxPages cap, heading enrichment without extra rows). Existing
  chunked-crawl test still passes.

## #9 — Keyword Research follows the selected property

- New `src/lib/keyword-deliverable.ts` normalizes names (strips `(Sage)`-style
  tags) and matches by exact name, then hostname (guarded `new URL`), returning
  `null` — never `TRAINED_KEYWORD_DELIVERABLES[0]` — when neither matches.
- `KeywordsPageClient` recomputes the match from `activeProperty.name/url` and
  syncs `selectedId` in an effect when the property changes. With no match it
  renders an explicit empty state ("No keyword research yet for …") with
  "Build it in Keyword Matrix" and a "View a sample deliverable" select, instead
  of silently showing another client's matrix.
- Tests: `tests/keyword-property-match.test.ts` (Curtis → empty state, SpringHill
  → own matrix, property switch, host-only match, malformed URL).

## #10 — Content Studio never opens blank

- Added `hasMatrixFor()` / `matrixRowsFor()` to `src/lib/keyword-deliverable.ts`;
  `/content` passes `initialStep={hasMatrixFor(property) ? 4 : 1}` and supplies
  the trained matrix rows to `Studio`.
- `Studio` initialises its matrix state from `initialMatrix`, guards step 4 with
  a "Content Studio needs a keyword matrix first" callout (buttons to step 1 and
  `/keywords/matrix`) when no matrix exists, and gives step 3 its own fallback
  panel. Every `step === n` branch now renders something.
- Tests: `tests/content-studio-no-blank.test.ts` (callout vs editor, step 3
  fallback, /content step selection per property).

## #11 — Client roster is never public

- `SetupStep.tsx` no longer imports `trained-properties.json`; its trained
  quick-pick is a 200 ms debounced `/api/properties/search?q=&limit=20` request
  that only runs for signed-in operators with >= 2 characters. Signed out it
  shows "Add property by URL" and a `/platform` sign-in link.
- `GET /api/properties/search` calls `requireOperator()` itself (defence in
  depth; middleware already gates `/api/properties`) and refuses queries under
  two characters. `requireOperator` accepts bearer token or signed session
  cookie (groundwork from `e68d859`).
- `PropertySwitcher` and `AppCommandPalette` use the new
  `useOperatorSignedIn()` hook: signed out they show no names/recent properties,
  only add-by-URL and the sign-in link.
- `scripts/check-no-roster-in-bundle.mjs` scans `.next/static/**/*.js` for the
  first 20 roster names as exact quoted literals and is chained after `next build`.
- Tests: `tests/property-roster-security.test.ts` (401 unauthenticated, bearer
  and signed-session results, 20-result cap, 2-character minimum, no JSON import
  in client code, bundle guard success/failure fixture). Full build passes with
  the guard.

## #11 follow-up — signed sessions work in Edge middleware

- Manual click-through exposed a runtime gap: `verifySessionToken()` passed
  `ArrayBuffer` instances to Web Crypto. Node accepted them, but the Edge
  runtime used by `src/middleware.ts` rejected them with "not instance of
  ArrayBuffer, Buffer, TypedArray, or DataView", so a signed-in operator still
  got 401 on `/api/properties/search` and the palette had no property results.
- `src/lib/platform/session.ts` now passes `Uint8Array` views directly.
  `tests/platform-session-edge.test.ts` stubs Web Crypto with the Edge contract
  and would have failed before this change.

## #12 — No hard-coded Google Doc

- Removed the real Doc id from `SetupStep.tsx` (placeholder is now
  `https://docs.google.com/document/d/…/edit`), `Studio.tsx` (`templateDocUrl`
  defaults to `""`), `TemplateSelector.tsx` (empty default), `src/lib/google.ts`
  and both `.env.example` values (now blank with comments).
- `createKeywordReportDoc()` resolves the template **before** calling Google, so
  Format A with no configured template fails with
  `Set GOOGLE_TEMPLATE_DOC_ID_A in Vercel (or paste a Google Doc URL in Property Setup).`
  instead of silently using someone else's Doc. The setup doc now lists the env var.
- Tests: `tests/no-hardcoded-google-doc.test.ts` scans `src/`, `chrome-extension/`
  and `.env.example` for the literal id, checks the blank env values, and asserts
  the clear runtime error. Typecheck, lint and the full Vitest suite pass.

## #13 — Auto-Detect mode explained

- `SeoVisibilityReportModal.tsx` now renders the three-way vanity-site selector
  as a `role="radiogroup"` with `role="radio"` + `aria-checked` buttons and a
  helper line/tooltip: "Auto-Detect: keeps slide 5 when the property has its own
  vanity site (not a brand-hosted page)".
- Added `src/lib/seo-visibility.ts`, a client-side mirror of the Python
  `is_brand_hosted_hotel()` domain/name rules, and shows "Detected: vanity site"
  or "Detected: brand-hosted" beside the toggle. Python remains the source of
  truth for the generated deck.
- Tests: `tests/seo-visibility-auto-detect.test.ts` (radiogroup semantics,
  helper text, both detection strings, domain/name detection cases).

## #14 — Live Slide Preview shows the property location

- `SeoVisibilityReportModal.tsx` reads `useWorkspace()` and passes
  `propertyName`, `propertyCity` and `propertyState` to `<SlideDeckPreview>`.
- Tests: `tests/seo-visibility-property-location.test.ts` renders the cover with
  a Denver, CO workspace property and asserts "Denver, CO" appears instead of
  "Property location not set"; it also checks the modal wiring.

## #15 — Sitemap sample fills input and reports progress

- `ARRIVE_SAMPLE_URL` is a named constant; the Sample button now calls both
  `setSitemapInput(ARRIVE_SAMPLE_URL)` and `runAudit(ARRIVE_SAMPLE_URL)`.
- `runAudit()` uses an `AbortController`, a Cancel button, a 55 s timeout with a
  clear message (below the Vercel Hobby limit), and a live status panel cycling
  "Fetching sitemap index…" → "Parsing child sitemaps…" → "Categorizing URLs…"
  with elapsed seconds.
- Tests: `tests/sitemap-sample-progress.test.ts` verifies the sample URL is used
  for both input and request and that progress/cancel/timeout wiring exists.
  (A jsdom click test was replaced with a source/contract test because the
  installed jsdom/html-encoding-sniffer combination fails to load under Vitest.)

## #16 — Clean client roster with a full merge log

- Added `scripts/dedupe-roster.ts` (npm `roster:dedupe`): groups by normalized
  URL host+path (ignoring trailing `/` and `/overview`), merges no-URL rows by
  normalized name, then cross-merges name matches across URL variants. It keeps
  the official full name, moves trailing parenthetical management tags into
  `managementCompany`, fixes cities named in the row's name/URL path (the two
  Boulder/Denver rows included) and removes only `Template` and `Nurunnobe Jisan`.
- Every merge, tag move, city change, category normalization and removal is in
  `docs/roster-merge-log.md` (32 merges, 2 removals, 31 city changes, 89 category
  normalizations; 311 → 277 rows). No client data is discarded; conflicting
  field values are recorded in the row notes and the log.
- Added `src/lib/roster-schema.ts` with a zod `category` enum (21 source
  spellings → 7 categories) and `tests/roster-clean.test.ts` validating all
  rows, rejecting duplicate normalized keys and checking the Boulder fixes and
  logged removals. The dedupe script is idempotent (second run: 0 changes).

## #17 — Command palette search is relevant

- Added `src/lib/command-filter.ts` (whole-word prefix matching, not cmdk's
  subsequence matching) and passed it through `CommandDialog` to the palette's
  `<Command>`; "Curtis" no longer matches "System Architecture".
- Tests: `tests/command-palette-filter.test.ts` checks the Curtis/audit cases,
  the exact filter wiring, and that audit-labelled tasks still match.

## #18 — /daily-session returns a real redirect

- Deleted `src/app/daily-session/page.tsx` (which returned 200 then redirected
  in the browser) and declared a permanent config redirect in
  `next.config.mjs`.
- Tests: `tests/daily-session-redirect.test.ts` (308 declaration and no page).
- Follow-up `0589639`: `tests/python/test_repo_links.py` now recognises routes
  declared in `next.config.mjs` redirects, and the DAILY_SESSION route guard
  asserts a 308 config redirect instead of a deleted `page.tsx`. `docs/DAILY_SESSION.md`
  was updated to match.

### Test-stability commit `fe96ac8`

`tests/security.test.ts` tampered with the last two base64url characters of a
signature; those bits can decode to the same bytes, so the assertion was flaky
depending on the token's expiry. It now flips a real signature byte. Auth code
is unchanged.

### Note on commit `e68d859`

That unpushed commit is labelled `fix(#3)` but its content — restoring
`src/lib/security/operator.ts` (dropped from `main` by a rebase), accepting a
valid platform session cookie, and adding `/api/properties` to the protected GET
prefixes — is the operator-auth groundwork required by **#11**. It also
protects the #2 status endpoint. No history was rewritten to re-label it; this
entry records the correct mapping for the final PR table.
## #19 — Copy actions report failure

- Added `src/lib/clipboard.ts` with `copyToClipboard()` returning a boolean, and
  replaced every `navigator.clipboard.writeText` call under `src/components/`
  (13 call sites) with awaited success/error reporting.
- Tests: `tests/clipboard.test.ts` (rejection, missing API, success, and a
  source scan that fails on any remaining unguarded write).

## Manual click-through (production build)

Run with `npm run build && npm start` on `http://localhost:3100` with
`ALLOW_EPHEMERAL_STORAGE=true`, `PLATFORM_OPERATOR_TOKEN` and
`PLATFORM_SESSION_SECRET` set. A second instance on `:3101` had the same token
and secret but **no** `ALLOW_EPHEMERAL_STORAGE`, to exercise the production
storage failure. `https://www.example.com/` was used for crawlable cases and
`https://httpbin.org/status/403` as the public, test-only 403 fixture (the SSRF
guard correctly refuses loopback fixtures). No hotel site was used as a blocked
fixture. One auto-pilot smoke run did crawl the active Marriott property (50
pages) through the normal UI; no further live hotel crawls were performed.

| # | Result | What was observed |
|---|--------|-------------------|
| 1 | PASS | `POST /api/tasks/site-crawl/run` on `:3101` with bearer auth returned HTTP 503 `{code:"storage_not_configured"}` with the exact `docs/SETUP_FREE_STACK.md` message; without auth it returned 401. |
| 2 | PASS | `/search-console` showed "Search Console: missing credentials" with the `GOOGLE_SERVICE_ACCOUNT_B64` + Restricted-user next step; `GET /api/gsc/status` was 401 signed out and 200 `missing_credentials` signed in. |
| 3 | PASS | Signed-out `/platform` showed "Sign in with the operator token to view runtime status" and no "unreachable" claim. After sign-in the Runtime status panel showed version, uptime, status and storage. `GET /api/platform/health` returned 200 with no session. |
| 4 | PASS | Auto-pilot showed step 1 "Completed (50 pages crawled)" and steps 2–7 honest `ANTHROPIC_API_KEY is not configured.` errors at 100% complete — no step left "Running". The `:3101` POST proved the storage failure path never starts dependent steps. |
| 5, 6 | PASS | Dashboard showed "Crawl blocked (HTTP 403) — no score measured", the blocked alert with whitelist/direct-test/Chrome-extension tips and "— / 100". `/geo` showed the same alert and "Not measured". `POST /api/full-audit` on the 403 fixture returned `overallScore: null`, all seven dimension scores `null`, `issues: []`, `geo: null` with reason "The site blocked our crawler (bot protection / firewall)." |
| 7 | PASS | `/audit/headings` on the 403 fixture showed "0" pages audited, "1 pages could not be audited / https://httpbin.org/status/403 (HTTP 403)" and no false "clean heading structures" message. On `example.com` it showed 1 page with a Missing H1 finding. |
| 8 | PASS | `/audit/pages` on the 403 fixture showed 1 row with real status 403; counters "200 OK 0 / With issues 1". The crawl API returned the blocked page with issue "Blocked by site (HTTP 403)". |
| 9 | PASS | Curtis Denver → "No keyword research yet for Curtis Denver" with "Build it in Keyword Matrix" and a sample selector. Switching to Springhill Suites Panama City Beach showed its own matrix (score 90, 30,700 monthly demand). |
| 10 | PASS | Curtis Denver (no matrix) opened Content Studio at step 1 "Property Setup", not a blank step 4; step 4 is disabled and its guarded callout is covered by the regression test. Springhill (with matrix) opened directly into the step 4 editor. |
| 11 | PASS | Signed out, the switcher and palette showed only "Add property by URL" + "Sign in to search trained properties"; search and GSC returned 401. After sign-in, "Curtis" in the palette returned only two Curtis property items and search returned results. Manual testing exposed that Edge middleware rejected signed sessions because `verifySessionToken` passed `ArrayBuffer`s to Web Crypto; fixed in two follow-up `fix(#11)` commits, after which the signed cookie returned 200. |
| 12 | PASS | `/content` template field is blank with the `GOOGLE_TEMPLATE_DOC_ID_A` hint. Source/test scan confirms the old Doc id is gone from `src/`, `chrome-extension/` and `.env.example`. |
| 13 | PASS | `Reports → SEO Visibility Deck (PPTX) → Generate` showed `role="radiogroup"` with three `role="radio"` options (Auto-Detect checked), "Detected: brand-hosted", and the helper "Auto-Detect: keeps slide 5 when the property has its own vanity site (not a brand-hosted page)". |
| 14 | PASS | `Reports → Slide Deck Preview → Generate` cover showed "Springhill Suites Panama City Beach - PFNSH" and "Panama City Beach, FL" instead of "Property location not set". |
| 15 | PASS | "Sample: Arrive" filled the input with `https://www.arrivehotels.com/sitemap.xml` and started "Fetching sitemap index… / Elapsed 0s · maximum 55s (Vercel Hobby limit) / Cancel". |
| 16 | PASS | `/api/properties/search?q=curtis` returned the cleaned roster (277 rows); Boulder hotels report "Boulder", and `docs/roster-merge-log.md` lists all 32 merges. |
| 17 | PASS | Palette "audit" returned only audit routes/tasks; "Curtis" returned only the two Curtis property items — no "System Architecture" subsequence match. |
| 18 | PASS | `GET /daily-session` returned HTTP 308 with `Location: /` on both instances. |
| 19 | PASS | On `/keywords`, with `navigator.clipboard.writeText` stubbed to reject, "Copy TSV" showed "Couldn't copy. Use Export CSV instead." and never showed the false success toast. |

## PR follow-up

- CI's `scripts/find-orphans.py` reported `src/lib/roster-schema.ts` as an
  unreachable product module because only `scripts/dedupe-roster.ts` and tests
  imported it. The server-side `/api/properties/search` route now validates the
  roster with `rosterSchema.parse(...)` at startup, so malformed rows fail loudly
  and the schema is part of the product import graph.
- Regression: `tests/roster-clean.test.ts` asserts the product route imports and
  parses with the shared schema; `python3 scripts/find-orphans.py` now passes.

## Merge with `origin/main`

- `origin/main` advanced while the PR was open. The merge keeps this branch's
  cleaned 277-row roster, full merge log and operator-session support, while
  taking main's new free tools, AI status, ML/governance gates and `BUILD_TIMESTAMP`.
- Main's `scripts/dedupe-trained-properties.ts --check` passes on the cleaned
  roster; `tests/trained-properties.test.ts` now expects zero review groups
  because #16 already merged and logged those variants.
- Main added `src/components/tools/ToolActions.tsx` after the #19 clipboard
  sweep, so it used an unguarded `navigator.clipboard.writeText`. It now uses
  `copyToClipboard()` and the source-scan regression test passes again.

## Second merge with `origin/main` (PR #92)

- Main added `src/data/property-hygiene.ts`, `scripts/check-trained-properties.ts`
  and same-name property variants back into the roster. This branch keeps the
  cleaned 277-row roster and the full #16 merge log; the new hygiene checks now
  expect zero placeholders, stubs and review groups, and still pass.
- `/api/properties/search` now validates with `rosterSchema`, applies main's
  defensive `cleanTrainedProperties()` filter, keeps bearer/session auth, the
  2-character minimum and the 20-result cap, and returns a server-generated
  `id` so same-name rows can be selected without shipping the roster to clients.
  `SetupStep` selects by that id; `PropertySwitcher` keeps its cmdk values
  distinct by including the URL.
- Regression: `tests/property-roster-security.test.ts` now asserts every match
  has an id; the main-side hygiene tests were updated to expect the cleaned
  roster.

