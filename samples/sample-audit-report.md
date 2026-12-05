# SEO-Studio Audit Report

- **URL:** https://example.com/bn/
- **Audited At:** 2026-12-05T00:00:00.000Z
- **Source:** web-app
- **Tool Version:** v0.2.0

## Summary

| Passed | Failed | Warnings | Rules-Based Checks | Interpretive Checks |
| :---: | :---: | :---: | :---: | :---: |
| 4 | 1 | 1 | 5 | 1 |

## Prioritized Findings

### [FAIL] Legacy Non-Unicode Bangla Encoding (Bijoy / ANSI) Detected
- **Category:** `bangla-multilingual` | **Severity:** `critical` | **Basis:** `rules-based`
- **Evidence:** Matched 2 legacy ANSI / Bijoy encoding patterns in page text.
- **Why it matters:** Search engines and LLMs cannot index or understand legacy SutonnyMJ / Bijoy ASCII text as Bangla; users without the custom font installed see broken Latin characters.
- **How to fix:** Convert legacy ANSI / Bijoy text to standard UTF-8 Unicode Bangla and include `<meta charset="utf-8">` in `<head>`.

### [WARNING] Unnormalized Bangla Unicode (NFD / Decomposed Characters) Detected
- **Category:** `bangla-multilingual` | **Severity:** `warning` | **Basis:** `rules-based`
- **Evidence:** Page text differs from Unicode NFC canonical form (likely decomposed ড়, ঢ়, or য় with separate nukta U+09BC).
- **Why it matters:** Decomposed Bangla characters can cause inconsistent keyword matching, broken in-page search, and duplicate URL slugs.
- **How to fix:** Normalize Bangla content and URL slugs using `text.normalize("NFC")` before publishing.

### [PASS] Valid `html[lang]` declaration
- **Category:** `bangla-multilingual` | **Severity:** `info` | **Basis:** `rules-based`
- **Evidence:** Declared lang="bn-BD".
- **Why it matters:** Accurately signals page language to crawlers and assistive technologies.
- **How to fix:** No action needed.

### [PASS] Bangla `<title>` fits within recommended visual grapheme bounds
- **Category:** `bangla-multilingual` | **Severity:** `info` | **Basis:** `rules-based`
- **Evidence:** Title length is 12 visual Bangla graphemes.
- **Why it matters:** Reduces risk of awkward mid-word truncation in SERPs.
- **How to fix:** No action needed.

### [PASS] Valid `hreflang` URLs and `x-default` fallback
- **Category:** `bangla-multilingual` | **Severity:** `info` | **Basis:** `rules-based`
- **Evidence:** Verified 3 hreflang tags with absolute URLs and x-default.
- **Why it matters:** Helps search engines serve the right language version to users.
- **How to fix:** No action needed.

### [PASS] Semantic landmarks and JSON-LD present for Bangla content
- **Category:** `geo-readiness` | **Severity:** `info` | **Basis:** `interpretive`
- **Evidence:** Detected both JSON-LD structured data and `<main>` / `<article>` landmark.
- **Why it matters:** Supports cleaner content extraction by search and AI systems.
- **How to fix:** No action needed.

---
> **Interpretation Note:** SEO-Studio combines deterministic rules-based checks with interpretive AI-search readiness guidance. Passing checks improve technical clarity, not guaranteed search rankings or AI citations.
