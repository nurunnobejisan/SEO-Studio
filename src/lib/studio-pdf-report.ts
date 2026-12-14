import type { UnifiedAuditSnapshot } from "./unified-audit-store";
import { APP_VERSION_LABEL } from "./app-version";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function provenanceBadge(p: "measured" | "estimated" | "unavailable"): string {
  if (p === "measured") {
    return `<span class="badge badge-measured">Measured</span>`;
  }
  if (p === "estimated") {
    return `<span class="badge badge-estimated">Estimated</span>`;
  }
  return `<span class="badge badge-unavailable">Unavailable</span>`;
}

export function buildExecutivePdfHtml(snapshot: UnifiedAuditSnapshot): string {
  const topFixes = snapshot.issues
    .filter((i) => i.severity === "critical" || i.severity === "warning")
    .slice(0, 5);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SEO & GEO Executive Report — ${escapeHtml(snapshot.hostname)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 16mm 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Bengali", sans-serif;
      color: #111827;
      line-height: 1.55;
      font-size: 11px;
      margin: 0;
      padding: 0;
    }
    .cover {
      border: 1px solid #e5e7eb;
      border-radius: 10px;
      padding: 20px;
      margin-bottom: 18px;
      background: #f9fafb;
      break-inside: avoid;
    }
    h1 { font-size: 20px; margin: 0 0 6px; color: #0f172a; }
    h2 { font-size: 14px; margin: 18px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #e5e7eb; color: #0f172a; }
    .meta { color: #4b5563; font-size: 10px; margin-bottom: 12px; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 12px 0; }
    .card {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 10px;
      background: #ffffff;
      break-inside: avoid;
    }
    .score { font-size: 20px; font-weight: 700; color: #0f172a; }
    .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.04em; color: #6b7280; }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 9999px;
      font-size: 9px;
      font-weight: 600;
    }
    .badge-measured { background: #d1fae5; color: #065f46; }
    .badge-estimated { background: #fef3c7; color: #92400e; }
    .badge-unavailable { background: #f3f4f6; color: #374151; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 10px; }
    th, td { border: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; font-weight: 600; }
    tr { break-inside: avoid; }
    pre {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px;
      font-size: 9px;
      white-space: pre-wrap;
      word-break: break-word;
      break-inside: avoid;
    }
    .page-break { page-break-before: always; }
  </style>
</head>
<body>
  <div class="cover">
    <div class="label">SEO & GEO Studio ${escapeHtml(APP_VERSION_LABEL)} · Executive Audit Report</div>
    <h1>${escapeHtml(snapshot.hostname)}</h1>
    <div class="meta">
      Target URL: ${escapeHtml(snapshot.url)} · Audited: ${escapeHtml(new Date(snapshot.timestamp).toLocaleString())} · Latency: ${snapshot.latencyMs}ms
    </div>
    <p style="margin: 0 0 10px; font-size: 10px; color: #374151;">
      <strong>Provenance Integrity:</strong> ${snapshot.provenanceCounts.measured} Measured · ${snapshot.provenanceCounts.estimated} Estimated · ${snapshot.provenanceCounts.unavailable} Unavailable.
      Live DOM layout metrics are never fabricated when absent in server-side HTML snapshots.
    </p>
    <div class="grid-4">
      <div class="card"><div class="label">SEO Score</div><div class="score">${snapshot.scores.seo}/100</div></div>
      <div class="card"><div class="label">GEO / AI Score</div><div class="score">${snapshot.scores.geo}/100</div></div>
      <div class="card"><div class="label">Technical Health</div><div class="score">${snapshot.scores.technical}/100</div></div>
      <div class="card"><div class="label">Schema Coverage</div><div class="score">${snapshot.scores.schema}/100</div></div>
    </div>
  </div>

  <h2>1. Executive Action Roadmap (Top Priority Fixes)</h2>
  <table>
    <thead>
      <tr><th>Severity</th><th>Category</th><th>Finding</th><th>Recommended Fix</th><th>Provenance</th></tr>
    </thead>
    <tbody>
      ${topFixes.length === 0 ? `<tr><td colspan="5">No critical or warning issues detected.</td></tr>` : topFixes.map((f) => `
        <tr>
          <td><strong>${escapeHtml(f.severity.toUpperCase())}</strong></td>
          <td>${escapeHtml(f.category)}</td>
          <td>${escapeHtml(f.title)}<br/><span style="color:#4b5563">${escapeHtml(f.measured)}</span></td>
          <td>${escapeHtml(f.fix)}</td>
          <td>${provenanceBadge(f.provenance)}</td>
        </tr>`).join("")}
    </tbody>
  </table>

  <h2>2. On-Page & SERP Pixel Analysis (580px / 920px Budget)</h2>
  <table>
    <thead><tr><th>Element</th><th>Current</th><th>Recommended</th><th>Budget</th></tr></thead>
    <tbody>
      <tr>
        <td><strong>Title Tag</strong></td>
        <td>${escapeHtml(snapshot.serp.title || "(missing)")} (${snapshot.serp.titlePx}px)</td>
        <td>${escapeHtml(snapshot.serp.recommendedTitle)} (${snapshot.serp.recommendedTitlePx}px)</td>
        <td>580px ${provenanceBadge("measured")}</td>
      </tr>
      <tr>
        <td><strong>Meta Description</strong></td>
        <td>${escapeHtml(snapshot.serp.description || "(missing)")} (${snapshot.serp.descriptionPx}px)</td>
        <td>${escapeHtml(snapshot.serp.recommendedDescription)} (${snapshot.serp.recommendedDescriptionPx}px)</td>
        <td>920px ${provenanceBadge("measured")}</td>
      </tr>
      <tr>
        <td><strong>Primary H1 & Canonical</strong></td>
        <td>H1: ${escapeHtml(snapshot.serp.h1 || "(missing)")}</td>
        <td>Canonical: ${escapeHtml(snapshot.serp.canonical || "(missing)")}</td>
        <td>DOM ${provenanceBadge("measured")}</td>
      </tr>
    </tbody>
  </table>

  <div class="page-break"></div>

  <h2>3. GEO & AI Search Readiness</h2>
  <p><strong>Citability Score:</strong> ${snapshot.geo.citabilityScore}/100 ${provenanceBadge("estimated")} · <strong>/llms.txt:</strong> ${snapshot.geo.llmsTxtFound ? "Detected" : "Not Found (Draft Generated)"} ${provenanceBadge("measured")}</p>
  <table>
    <thead><tr><th>AI Crawler</th><th>robots.txt Status</th><th>Provenance</th></tr></thead>
    <tbody>
      ${snapshot.geo.crawlers.map((c) => `<tr><td>${escapeHtml(c.bot)}</td><td>${escapeHtml(c.status)}</td><td>${provenanceBadge("measured")}</td></tr>`).join("")}
    </tbody>
  </table>
  <div class="label">Recommended /llms.txt Blueprint</div>
  <pre>${escapeHtml(snapshot.geo.llmsTxtDraft)}</pre>

  <h2>4. Structured Data (JSON-LD) Appendix</h2>
  <p><strong>Detected Types:</strong> ${snapshot.schema.detectedTypes.length > 0 ? escapeHtml(snapshot.schema.detectedTypes.join(", ")) : "None detected"} ${provenanceBadge("measured")}</p>
  <div class="label">Recommended JSON-LD Block</div>
  <pre>${escapeHtml(snapshot.schema.recommendedJsonLd)}</pre>

  <h2>5. Keyword & Content Profile</h2>
  <p><strong>Word Count:</strong> ${snapshot.content.wordCount} words · <strong>Reading Time:</strong> ~${snapshot.content.readingTimeMin} min ${provenanceBadge("measured")}</p>
  <table>
    <thead><tr><th>Term</th><th>Occurrences</th><th>Density</th><th>Provenance</th></tr></thead>
    <tbody>
      ${snapshot.content.topKeywords.slice(0, 10).map((k) => `<tr><td>${escapeHtml(k.term)}</td><td>${k.count}</td><td>${k.densityPct.toFixed(2)}%</td><td>${provenanceBadge("measured")}</td></tr>`).join("")}
    </tbody>
  </table>

  <h2>6. Multi-Page Crawl Snapshot</h2>
  <table>
    <thead><tr><th>URL</th><th>Status</th><th>Title</th><th>Words</th><th>Issues</th></tr></thead>
    <tbody>
      ${snapshot.crawlRows.map((r) => `<tr><td>${escapeHtml(r.url)}</td><td>${r.status}</td><td>${escapeHtml(r.title)}</td><td>${r.wordCount}</td><td>${r.issueCount}</td></tr>`).join("")}
    </tbody>
  </table>
</body>
</html>`;
}

export function triggerExecutivePdfDownload(snapshot: UnifiedAuditSnapshot): void {
  if (typeof window === "undefined") return;
  const html = buildExecutivePdfHtml(snapshot);
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
    // Fallback: download as print-ready HTML if popup is blocked
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${snapshot.hostname}-seo-geo-report.html`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 350);
}
