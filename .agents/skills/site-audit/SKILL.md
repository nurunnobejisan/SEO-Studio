---
name: site-audit
description: Run a crawl-backed SEO-Studio audit and respect project page locks.
---

# Site audit

1. Read the project domain, priority pages, and locked pages before proposing changes.
2. Confirm the target URL and crawl scope with the user.
3. Run `run_site_audit` once for the agreed URL.
4. Summarize measured crawl findings separately from interpretive recommendations.
5. Do not recommend edits to locked pages. Check the 45-day change log before suggesting another change to a recently edited URL.
6. Include fetch errors and inaccessible pages as unavailable rather than treating them as passing.
7. Only enable JavaScript-rendered DataForSEO extraction when the user explicitly wants it; it can add paid provider tasks, so show the provider pricing page before running.
