/**
 * Clean, shareable audit report exporters (Markdown and JSON).
 *
 * Produces prioritized findings with a clear interpretation disclaimer. No
 * dependency on DOM or Node-only APIs — safe to call from the Web App or the
 * Chrome Extension.
 */

import { AuditReport } from './auditTypes';

export function exportReportAsJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function exportReportAsMarkdown(report: AuditReport): string {
  const lines: string[] = [
    '# SEO-Studio Audit Report',
    '',
    `- **URL:** ${report.auditedUrl}`,
    `- **Audited At:** ${report.timestampIso}`,
    `- **Source:** ${report.source}`,
    `- **Tool Version:** v${report.toolVersion}`,
    '',
  ];

  if (report.error) {
    lines.push(
      `## Audit Could Not Complete (${report.error.code})`,
      '',
      `- **Reason:** ${report.error.message}`,
      `- **Recommended Next Step:** ${report.error.suggestedAction}`,
      '',
      `> ${report.disclaimer}`
    );
    return lines.join('\n');
  }

  lines.push(
    '## Summary',
    '',
    '| Passed | Failed | Warnings | Rules-Based Checks | Interpretive Checks |',
    '| :---: | :---: | :---: | :---: | :---: |',
    `| ${report.summary.passed} | ${report.summary.failed} | ${report.summary.warnings} | ${report.summary.rulesBasedCount} | ${report.summary.interpretiveCount} |`,
    '',
    '## Prioritized Findings',
    ''
  );

  for (const finding of report.findings) {
    const badge =
      finding.status === 'fail'
        ? 'FAIL'
        : finding.status === 'warning'
        ? 'WARNING'
        : finding.status === 'skipped'
        ? 'SKIPPED'
        : 'PASS';

    lines.push(
      `### [${badge}] ${finding.title}`,
      `- **Category:** \`${finding.category}\` | **Severity:** \`${finding.severity}\` | **Basis:** \`${finding.basis}\``,
      `- **Evidence:** ${finding.evidence}`,
      `- **Why it matters:** ${finding.whyItMatters}`,
      `- **How to fix:** ${finding.howToFix}`,
      ''
    );
  }

  lines.push('---', `> **Interpretation Note:** ${report.disclaimer}`);
  return lines.join('\n');
}
