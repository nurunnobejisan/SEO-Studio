# Worked GEO example

A single end-to-end walkthrough of the playbook (see `PLAYBOOK.md`) for one
illustrative property. Every number below is **illustrative**, not measured —
the point is to show the workflow and the arithmetic, not to state facts about
any real hotel. Real runs must always substitute measured values, or the honest
labels from `PLAYBOOK.md` §6 ("unavailable" is a valid result).

## The property

We use the same fictional property as the playbook's `llms.txt` sample:

- Name: **Example Hotel** (independent, 120 rooms, downtown Denver)
- Site: `https://examplehotel.com` (illustrative domain, not crawled here)

## Step 1 — Crawl access

Fetch `https://examplehotel.com/robots.txt` and read the AI-crawler groups:

```
User-agent: GPTBot
Allow: /

User-agent: CCBot
Disallow: /

User-agent: *
Allow: /
```

Result: `GPTBot` allowed, `CCBot` blocked, everything else falls through to the
`*` group and is allowed. This is a **measured** result (from the live file),
so it goes in the report as-is. If the fetch had failed, the entry would read
`robots.txt: unavailable` — we do not assume access.

## Step 2 — Publish /llms.txt

`https://examplehotel.com/llms.txt` is published:

```markdown
# Example Hotel

> A 120-room boutique hotel in downtown Denver.

## Rooms

- [Rooms and suites](https://examplehotel.com/rooms)
- [Accessibility](https://examplehotel.com/accessibility)
```

Checklist from the playbook: H1 project name ✓, one-line blockquote ✓, `##`
sections ✓, absolute links ✓, plain Markdown ✓, under 512 KB ✓.

## Step 3 — Citability score

Citability is an **estimated** score
(`estimated` label comes from `PLAYBOOK.md` §3):

```
citability = round(structured_data×0.25 + answer_coverage×0.25
                 + entity_signals×0.15 + content_depth×0.15 + citations×0.20)
```

Illustrative sub-scores for Example Hotel after adding `Hotel` + `FAQPage`
JSON-LD and rewriting three H2s as buyer questions:

| Input | Value | Why (illustrative) |
| --- | --- | --- |
| `structured_data` | 60 | `Hotel` JSON-LD present, no `sameAs` yet |
| `answer_coverage` | 50 | 3 of 6 key H2s have 40–60 word answers |
| `entity_signals` | 40 | name + address consistent, no `sameAs` links |
| `content_depth` | 70 | room pages > 600 words, spa page thin |
| `citations` | 20 | no cited sources on any page yet |

```
citability = round(60×0.25 + 50×0.25 + 40×0.15 + 70×0.15 + 20×0.20)
           = round(15 + 12.5 + 6 + 10.5 + 4)
           = 48
```

Priorities from the playbook, in order: add cited statistics and source links
(`citations` has the lowest value and a 0.20 weight), complete `sameAs`
(`entity_signals`), then finish the remaining three H2 answers. A full audit
replaces these sub-scores with the rules-engine output; the arithmetic above
is the documented formula, applied unchanged.

## Step 4 — Measure AI visibility

With `OPENAI_API_KEY` set (adapter enabled, see `VISIBILITY_TRACKING.md`), run
a hotel-mode prompt set via `POST /api/visibility`:

```json
{
  "targetUrl": "https://examplehotel.com",
  "brand": "Example Hotel",
  "mode": "hotel",
  "city": "Denver",
  "category": "boutique hotel",
  "maxPrompts": 8
}
```

Illustrative per-prompt results (each row is one measured provider answer):

| Prompt | Provider | mentioned | Cited domains |
| --- | --- | --- | --- |
| "pet-friendly boutique hotel downtown Denver" | chatgpt | `false` | two competitor domains, city tourism board |
| "boutique hotel near Denver convention center" | chatgpt | `true` | examplehotel.com, city tourism board |
| "where to stay for a Denver weekend market" | chatgpt | `null` | — provider unavailable for this call |

Reading the table with the honesty rules:

- `false` is a **measured absence**: the provider answered, Example Hotel was
  not mentioned. That prompt is a gap.
- `true` is a measured mention; the cited domains show *which* pages the
  answer leaned on.
- `null` is **not** a gap — no answer was measured, so there is nothing to
  compare. It is listed as unmeasured.

## Step 5 — Turn a gap into a plan, not a change

The gap ("pet-friendly boutique hotel downtown Denver") becomes a
`pending_approval` plan in `healing/`: a proposed H2 rewrite ("Are there pet
friendly boutique hotels in downtown Denver?") with a 40–60 word answer draft.
Nothing is applied automatically — an operator approves or rejects it in the
approval queue.

## Step 6 — Track drift

Baseline the audit, then gate on it:

```bash
npm run geo:drift -- baseline.json current.json --threshold 5
```

If a later audit scores citability 44 against the 48 baseline, that is a 4
point drop — inside the 5 point threshold, so the gate passes (and the trend
still gets a look). Removing the `llms.txt` or blocking a crawler fails the
gate regardless of the score.
