import type { AuditDiffRecord, PageAuditRecord } from "./crawl-store";

export function computeAuditDiff(
  runId: string,
  prevRunId: string,
  currentPages: PageAuditRecord[],
  prevPages: PageAuditRecord[],
  currentHealthScore: number,
  prevHealthScore: number
): AuditDiffRecord {
  const prevIssueKeys = new Set<string>();
  for (const p of prevPages) {
    for (const iss of p.issuesJson) {
      prevIssueKeys.add(`${p.url}::${iss.issueId}`);
    }
  }

  const currentIssueKeys = new Set<string>();
  const regressionsJson: Array<{ url: string; issueId: string; severity: string }> = [];

  for (const p of currentPages) {
    for (const iss of p.issuesJson) {
      const key = `${p.url}::${iss.issueId}`;
      currentIssueKeys.add(key);
      if (!prevIssueKeys.has(key)) {
        regressionsJson.push({
          url: p.url,
          issueId: iss.issueId,
          severity: iss.severity,
        });
      }
    }
  }

  let resolvedIssuesCount = 0;
  for (const key of prevIssueKeys) {
    if (!currentIssueKeys.has(key)) {
      resolvedIssuesCount++;
    }
  }

  return {
    runId,
    prevRunId,
    newIssuesCount: regressionsJson.length,
    resolvedIssuesCount,
    scoreDelta: Math.round((currentHealthScore - prevHealthScore) * 100) / 100,
    regressionsJson,
    createdAt: new Date().toISOString(),
  };
}
