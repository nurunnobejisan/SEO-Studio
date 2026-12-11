---
name: backlinks
description: Map the link graph found on a domain homepage with the native crawler. Zero API keys.
---

# Link graph review

1. Confirm the project domain and any competitor domains with the user.
2. Call `get_link_graph` once per requested domain.
3. Report internal/external link counts and external hosts as homepage-crawl evidence with the retrieval date.
4. Be explicit: this is the link graph present on the crawled homepage, not a web-wide backlink index. External backlink totals require a provider and are never estimated here.
5. For a full-site link graph, use `run_site_audit` via the site-audit skill.
