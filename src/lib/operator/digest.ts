/**
 * Operator digest (WS1 PR 1d).
 *
 * The digest is built exclusively from an already tenant/property-scoped
 * `OperatorState`, so it can never include another tenant's proposals, issues
 * or deployments. Delivery stays side-effect free: we return a preview plus the
 * existing Gmail compose / `mailto:` links rather than assuming a mail provider.
 */

import "server-only";
import type { OperatorState } from "./state.ts";

export interface DigestPreferences {
  enabled: boolean;
  recipients: string[];
}

export interface OperatorDigest {
  propertyId: string;
  generatedAt: string;
  subject: string;
  body: string;
  counts: { proposals: number; issues: number; failedDeployments: number };
  items: string[];
}

const EMAIL_PATTERN = /^[^\s@,;:<>"]{1,64}@[^\s@,;:<>"]{1,190}\.[A-Za-z]{2,}$/;

export function validRecipient(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

function shortId(value: string): string {
  return value.slice(0, 8);
}

/** Pure builder — no network, no writes, no invented numbers. */
export function buildOperatorDigest(
  state: OperatorState,
  propertyId: string,
  at: string = new Date().toISOString(),
): OperatorDigest {
  const proposals = state.proposals.filter((item) => item.status === "pending");
  const issues = state.issues.filter((item) => item.status === "open" || item.status === "reopened");
  const failedDeployments = state.deployments.filter(
    (item) => item.status === "failed" || item.status === "rolled_back",
  );

  const items: string[] = [
    ...proposals.map(
      (item) => `Proposal ${shortId(item.id)} (${item.risk} risk) awaits review: ${item.targetUrl}`,
    ),
    ...issues.map(
      (item) => `Issue ${item.issueKey} (${item.status}) on ${item.category || "site"}: ${item.id.slice(0, 8)}`,
    ),
    ...failedDeployments.map(
      (item) => `Deployment ${shortId(item.id)} ${item.status} on ${item.cmsTarget || "site"}`,
    ),
  ];

  const counts = {
    proposals: proposals.length,
    issues: issues.length,
    failedDeployments: failedDeployments.length,
  };
  const subject =
    counts.proposals + counts.issues + counts.failedDeployments === 0
      ? `[SEO Studio] Operator digest — no action needed (${propertyId.slice(0, 8)})`
      : `[SEO Studio] Operator digest — ${counts.proposals} proposal(s), ${counts.issues} issue(s), ${counts.failedDeployments} failed deployment(s)`;

  const body = [
    `SEO Studio operator digest for property ${propertyId}`,
    `Generated ${at}`,
    "",
    `Pending proposals: ${counts.proposals}`,
    `Open/reopened issues: ${counts.issues}`,
    `Failed/rolled-back deployments: ${counts.failedDeployments}`,
    "",
    ...(items.length > 0 ? items.map((item) => `- ${item}`) : ["No operator action required."]),
    "",
    "Sign in to the Operator page to review and decide.",
  ].join("\n");

  return { propertyId, generatedAt: at, subject, body, counts, items };
}

export interface DigestCompose {
  preview: { to: string; subject: string; body: string };
  webComposeUrl: string;
  mailtoUrl: string;
}

/** Compose links only — no email is sent from the server. */
export function composeDigest(digest: OperatorDigest, recipients: string[]): DigestCompose {
  const to = recipients.map((value) => value.trim()).filter(Boolean).join(", ");
  return {
    preview: { to, subject: digest.subject, body: digest.body },
    webComposeUrl: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(digest.subject)}&body=${encodeURIComponent(digest.body)}`,
    mailtoUrl: `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(digest.subject)}&body=${encodeURIComponent(digest.body)}`,
  };
}

export function normalizeRecipients(values: unknown): string[] {
  const raw = Array.isArray(values)
    ? values
    : typeof values === "string"
      ? values.split(/[,;]/)
      : [];
  return [...new Set(raw.map((value) => String(value).trim()).filter(Boolean))];
}
