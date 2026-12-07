/**
 * Core audit output schema for SEO-Studio.
 *
 * Every finding is explicitly labelled with a `basis` so consumers can tell
 * deterministic, spec-driven checks (`rules-based`) apart from heuristic
 * AI-search / GEO guidance (`interpretive`). No finding ever implies that a
 * high score guarantees rankings or citations — see the disclaimer on
 * `AuditReport`.
 *
 * These types are dependency-free pure TypeScript so the same schema is shared
 * identically by the Next.js Web App, the Chrome Extension, and any CLI.
 */

export type AuditBasis = 'rules-based' | 'interpretive';

export type AuditCategory =
  | 'technical-seo'
  | 'on-page-seo'
  | 'geo-readiness'
  | 'bangla-multilingual';

export type AuditSeverity = 'critical' | 'warning' | 'info';

export type CheckStatus = 'pass' | 'fail' | 'warning' | 'skipped';

export interface AuditFinding {
  /** Stable unique identifier, e.g. "bn-legacy-encoding". */
  id: string;
  /** Human-readable check name. */
  title: string;
  category: AuditCategory;
  severity: AuditSeverity;
  /**
   * "rules-based": deterministic HTML / HTTP / encoding / specification check.
   * "interpretive": heuristic guidance for AI-search / GEO readiness.
   */
  basis: AuditBasis;
  status: CheckStatus;
  /** Exact snippet, count, or attribute found during inspection. */
  evidence: string;
  /** Plain-language explanation of impact. */
  whyItMatters: string;
  /** Concrete, copy-pasteable fix instruction (code / HTML snippet). */
  howToFix: string;
}

export interface AuditFetchError {
  code: 'NETWORK_ERROR' | 'HTTP_ERROR' | 'EMPTY_HTML' | 'INVALID_URL';
  httpStatus?: number;
  message: string;
  suggestedAction: string;
}

export interface AuditReport {
  toolVersion: string;
  auditedUrl: string;
  timestampIso: string;
  source: 'web-app' | 'chrome-extension';
  /** Present if the page could not be reliably fetched or parsed. */
  error?: AuditFetchError;
  summary: {
    passed: number;
    failed: number;
    warnings: number;
    skipped: number;
    rulesBasedCount: number;
    interpretiveCount: number;
  };
  findings: AuditFinding[];
  disclaimer: string;
}
