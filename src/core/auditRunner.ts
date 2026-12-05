/**
 * Audit orchestrator with honest failure modes.
 *
 * Runs the Bangla & Multilingual pack (and future core checks) against a page,
 * surfacing an actionable error state when the target cannot be fetched or
 * parsed instead of emitting a misleading "passing" audit on incomplete data.
 *
 * Designed to run identically in Node (Web App / CLI) and browser / Chrome
 * Extension contexts using only standard `fetch`, `URL`, and `AbortController`.
 */

import { AuditFinding, AuditReport } from './auditTypes';
import { runBanglaMultilingualPack } from '../packs/banglaMultilingualPack';

export interface RunAuditOptions {
  url: string;
  source: 'web-app' | 'chrome-extension';
  /** Optional pre-fetched HTML (used by Chrome Extension or unit tests). */
  html?: string;
  visibleText?: string;
  timeoutMs?: number;
}

export async function runAudit(options: RunAuditOptions): Promise<AuditReport> {
  const timestampIso = new Date().toISOString();
  const baseDisclaimer =
    'SEO-Studio combines deterministic rules-based checks with interpretive AI-search readiness guidance. Passing checks improve technical clarity, not guaranteed search rankings or AI citations.';

  // --- Validate the URL ------------------------------------------------
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(options.url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Unsupported protocol');
    }
  } catch {
    return {
      toolVersion: '0.2.0',
      auditedUrl: options.url,
      timestampIso,
      source: options.source,
      error: {
        code: 'INVALID_URL',
        message: `Invalid URL "${options.url}". Please enter a full http:// or https:// URL.`,
        suggestedAction: 'Include the protocol, e.g., https://example.com',
      },
      summary: {
        passed: 0,
        failed: 0,
        warnings: 0,
        skipped: 0,
        rulesBasedCount: 0,
        interpretiveCount: 0,
      },
      findings: [],
      disclaimer: baseDisclaimer,
    };
  }

  // --- Fetch HTML (unless pre-supplied) --------------------------------
  let html = options.html;

  if (html === undefined) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);

    try {
      const response = await fetch(parsedUrl.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SEO-Studio-Auditor/0.2 (+https://github.com/nurunnobejisan/SEO-Studio)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (!response.ok) {
        return {
          toolVersion: '0.2.0',
          auditedUrl: parsedUrl.toString(),
          timestampIso,
          source: options.source,
          error: {
            code: 'HTTP_ERROR',
            httpStatus: response.status,
            message: `Target server returned HTTP ${response.status} (${response.statusText}).`,
            suggestedAction:
              response.status === 403 || response.status === 429
                ? 'The site blocked automated server requests. Open this URL in Chrome and run the SEO-Studio Chrome Extension instead.'
                : 'Verify the URL is publicly accessible and returns HTTP 200.',
          },
          summary: {
            passed: 0,
            failed: 0,
            warnings: 0,
            skipped: 0,
            rulesBasedCount: 0,
            interpretiveCount: 0,
          },
          findings: [],
          disclaimer: baseDisclaimer,
        };
      }

      html = await response.text();
    } catch (err) {
      return {
        toolVersion: '0.2.0',
        auditedUrl: parsedUrl.toString(),
        timestampIso,
        source: options.source,
        error: {
          code: 'NETWORK_ERROR',
          message:
            err instanceof Error
              ? `Could not fetch page: ${err.message}`
              : 'Network error while fetching page.',
          suggestedAction:
            'Check your internet connection, CORS restrictions, or run the audit locally using the Chrome Extension.',
        },
        summary: {
          passed: 0,
          failed: 0,
          warnings: 0,
          skipped: 0,
          rulesBasedCount: 0,
          interpretiveCount: 0,
        },
        findings: [],
        disclaimer: baseDisclaimer,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Reject empty / non-HTML content ---------------------------------
  if (!html || html.trim().length < 20) {
    return {
      toolVersion: '0.2.0',
      auditedUrl: parsedUrl.toString(),
      timestampIso,
      source: options.source,
      error: {
        code: 'EMPTY_HTML',
        message: 'The response contained empty or non-HTML content.',
        suggestedAction: 'Ensure the target URL serves an HTML document.',
      },
      summary: {
        passed: 0,
        failed: 0,
        warnings: 0,
        skipped: 0,
        rulesBasedCount: 0,
        interpretiveCount: 0,
      },
      findings: [],
      disclaimer: baseDisclaimer,
    };
  }

  // --- Run checks -------------------------------------------------------
  const findings: AuditFinding[] = [
    ...runBanglaMultilingualPack({
      url: parsedUrl.toString(),
      html,
      visibleText: options.visibleText,
    }),
  ];

  // Prioritize failures first, then warnings, then passes.
  const statusOrder = { fail: 0, warning: 1, skipped: 2, pass: 3 };
  findings.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);

  return {
    toolVersion: '0.2.0',
    auditedUrl: parsedUrl.toString(),
    timestampIso,
    source: options.source,
    summary: {
      passed: findings.filter((f) => f.status === 'pass').length,
      failed: findings.filter((f) => f.status === 'fail').length,
      warnings: findings.filter((f) => f.status === 'warning').length,
      skipped: findings.filter((f) => f.status === 'skipped').length,
      rulesBasedCount: findings.filter((f) => f.basis === 'rules-based').length,
      interpretiveCount: findings.filter((f) => f.basis === 'interpretive').length,
    },
    findings,
    disclaimer: baseDisclaimer,
  };
}
