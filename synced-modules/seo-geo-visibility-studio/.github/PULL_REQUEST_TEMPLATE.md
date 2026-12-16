## What changed

<!-- One or two sentences. Link the issue if there is one. -->

## Which step does this touch?

- [ ] Step 1 — Organic Positions
- [ ] Step 2 — Referring Domains / brand-safety crawler
- [ ] Step 3 — AI Visibility
- [ ] Step 4 — Report & deck
- [ ] Studio UI / docs / tooling

## How was it verified?

```bash
npm run typecheck
npm run lint
npm test
```

<!-- Paste the relevant output, or describe the manual check (which export, which property). -->

## Data-honesty checklist

- [ ] No metric is invented: missing input still renders as `unavailable`, not as `0`
- [ ] Client data in tests/screenshots is synthetic or redacted
- [ ] Numbers in the deck and the web report come from the same code path
