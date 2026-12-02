# Documentation Index

Full map of SEO Studio's documentation. Start here, then follow the links
below to the specific area you need.

## Start here

| Document | Description |
| --- | --- |
| [README](../README.md) | Project overview, quick start, commands, and configuration |
| [Project structure](PROJECT_STRUCTURE.md) | Where every directory and file lives |
| [Architecture](ARCHITECTURE.md) | System topology, extension runtime, platform, and data contracts |
| [Technical specification](SPEC.md) | Detailed behavior and interfaces |

## Working on the code

| Document | Description |
| --- | --- |
| [Testing](TESTING.md) | Test suites, husky hooks, CI gates, and local CI reproduction |
| [API reference](API_REFERENCE.md) | Every HTTP route, auth mechanisms, and error shape |
| [Backlog & task registry](TASKS.md) | The task list with done-criteria and status |
| [Progress log](PROGRESS.md) | Master run history — what landed and when |
| [Engineering standards](GEMINI.md) | Engineering and standards rules for contributors |

## Feature guides

| Document | Description |
| --- | --- |
| [Vertical packs](PACKS.md) | How to author a custom vertical pack |
| [Universal mode](UNIVERSAL_MODE.md) | Non-hospitality sites and CMS-agnostic audits |
| [CMS integrations](CMS_INTEGRATIONS.md) | WordPress, Shopify, Webflow, and HTML adapters |
| [Self-healing pipeline](SELF_HEALING_PIPELINE.md) | Patch generation, review, and application |
| [Self-hosted AI & `seo-studio:9b`](SELF_HOSTED_AI.md) | Own-model runtime, `seo-studio:9b`, gateway, Docker Compose, and egress rules |
| [International SEO (Bangla / Banglish)](INTERNATIONAL_SEO.md) | `en` / `bn` / `bn-Latn` detection, Bengali pixel widths, and hreflang checks |
| [AI visibility methodology](ai-visibility-methodology.md) | Bangla, English, and Banglish AI-answer mention/citation methodology |
| [Benchmark staging (WS4)](../benchmark/README.md) | Licence-isolated public benchmark candidate staging and gate |
| [AI SEO brain](AI_SEO_BRAIN.md) | Agents, tools, routing, and RAG |
| [Brain](BRAIN.md) | SEO Studio brain overview |
| [Reporting](REPORTING.md) | HTML/PDF/CSV/PPTX export behavior and provenance |
| [Platform runtime](PLATFORM_RUNTIME.md) | Operator console, durable storage, approvals |
| [SEO expert guide](SEO_EXPERT_GUIDE.md) | Operator workflow |

## Data & governance

| Document | Description |
| --- | --- |
| [Security](SECURITY.md) | Security policy, private reporting process, and supported versions |
| [Outcomes](OUTCOMES.md) | Outcome logging |
| [Judgment](JUDGMENT.md) | L2 judgment — effect estimates from outcomes |
| [Attribution](ATTRIBUTION.md) | Source code attribution and license inventory |
| [Inventory](INVENTORY.md) | Comprehensive file inventory |
| [Repository audit](REPOSITORY_AUDIT.md) | Findings, remediation status, and known limitations |
| [Roadmap](ROADMAP_UNIVERSAL_AUDIT_AND_CMS_AUTOFIX.md) | Phases and remaining work |

## Worked example: what an llms.txt check reports

This is an invented example. `www.example.com` is not a real audited site, and the numbers below
describe only the sample file, not traffic, rankings or AI citations.

Suppose `https://www.example.com/llms.txt` answers HTTP 200 with this body (102 bytes):

```md
# Example Co

We sell example things.

## Docs
- [Guide](https://www.example.com/guide): How it works
```

`validateLlmsTxt` in `rules/geo/llms-txt.ts` reads it and reports status `present`, HTTP status
200 and a score of 86. Each check passes or fails on its own:

| Check | Result | Detail |
| --- | --- | --- |
| Starts with an H1 project name | pass | `Example Co` |
| Includes a blockquote summary | **fail** | `No '> summary' line found` |
| Has at least one `##` section | pass | `1 section heading(s)` |
| Contains at least one absolute http(s) link | pass | `1 valid of 1 Markdown link(s)` |
| Is plain Markdown, not an HTML page | pass | `No HTML document markers` |
| Under 512 KB | pass | `102 bytes` |
| No template placeholders | pass | `No placeholders found` |

The one failure is the summary: the line `We sell example things.` is plain text, and the check
looks for a line that starts with `> `. Changing it to `> We sell example things.` makes that check
pass.

When the file is missing (HTTP 404 or 410) the check reports status `absent` with a score of 0, and
the GEO audit adds the issue `geo-llms-txt-missing` ("Publish /llms.txt"). For the wider workflow
(robots checks, citability, drift and approval-gated gap plans) see the [GEO playbook](geo/PLAYBOOK.md).

## Chrome extension MVP (unpacked)

The first-release scope is deliberately unpacked-only: on-page SEO signals,
the structured-data (JSON-LD) snapshot, and GEO / AI-visibility hints for the
current page. No Chrome Web Store submission, listing assets or store assets
are part of this scope.

Build and verify from a clean checkout:

```bash
cd chrome-extension && npm ci && npx tsc --noEmit && npm run build && cd ..
npm run extension:smoke -- --dist
```

`scripts/smoke-extension.mjs` checks the MV3 manifest, the popup/side-panel
entry points, the `EXTRACT_PAGE_DATA` / `OPEN_SIDEPANEL` messaging path, JSON-LD
extraction, all eight existing side-panel tabs and the provenance-labelled GEO
card. Without `--dist` it runs a source-only check suitable for CI.

Manual click-through (unpacked load only):

1. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**
   and select `chrome-extension/dist`. Confirm the MV3 card loads with no
   errors on the extension card.
2. Open any `https://` page, click the toolbar icon, and use the popup's
   **Re-scan live DOM** control. The popup should show title/meta pixel
   meters, headings and image-alt signals from the current page.
3. Click **Open Full Side Panel Workspace**. Visit each tab — **Overview**,
   **Live Audit**, **Compare**, **Studio**, **Dataset**, **Overlays**,
   **Batch**, **Settings** — and confirm no panel is missing or renamed.
4. On **Overview**, confirm the **GEO · AI Visibility** card labels each hint
   `measured`, `estimated` or `unavailable`; on **Live Audit** / header,
   confirm the schema count reflects the page's JSON-LD snapshot.
5. Open **Console** for the popup, side panel, content script and service
   worker from `chrome://extensions` → **Inspect views**. Confirm no console
   errors; messaging is exercised by the popup re-scan and side-panel open.

Coverage lives in `tests/extension-mvp-smoke.test.ts`; status is recorded in
`docs/audit/FEATURE-STATUS.md`.

## Illustrative example pricing (public `/pricing`)

The public `/pricing` page is a **static illustration**, not a commercial
offer. Each tier name, amount, period and feature list comes from the typed
`PRICING_TIERS` config in `src/config/pricing.ts`, and every amount/period
carries the visible label `Example only — not a live offer / no checkout`.
There is no checkout, billing key, payment provider or invented discount, and
no traffic/ranking/citation metrics appear on the page. The route has its own
validated metadata and canonical `/pricing`, is linked from the public header
and included in `src/app/sitemap.ts`; `/` remains the app dashboard. Tests in
`tests/pricing-page.test.ts` and `tests/route-metadata.test.ts` lock the copy,
the nav/sitemap entry, the illustrative labels and the unchanged existing
routes. Status is recorded in `docs/audit/FEATURE-STATUS.md`.
