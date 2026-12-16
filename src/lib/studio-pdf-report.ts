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

function scoreBar(val: number): string {
  const clamped = Math.max(0, Math.min(100, val));
  const color = clamped >= 80 ? "#10b981" : clamped >= 50 ? "#f59e0b" : "#ef4444";
  return `<div class="bar-track"><div class="bar-fill" style="width:${clamped}%;background:${color};"></div></div>`;
}

export function buildExecutivePdfHtml(snapshot: UnifiedAuditSnapshot): string {
  const topFixes = snapshot.issues
    .filter((i) => i.severity === "critical" || i.severity === "warning")
    .slice(0, 8);
  const composite = Math.round(
    (snapshot.scores.seo +
      snapshot.scores.geo +
      snapshot.scores.technical +
      snapshot.scores.schema) /
      4
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SEO & GEO Executive Report — ${escapeHtml(snapshot.hostname)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 14mm 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans Bengali", sans-serif;
      color: #0f172a;
      line-height: 1.55;
      font-size: 10.5px;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #f8fafc;
      border-radius: 12px;
      padding: 22px 24px;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .hero-eyebrow {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #94a3b8;
      font-weight: 600;
    }
    .hero h1 {
      font-size: 22px;
      margin: 4px 0 6px;
      color: #ffffff;
      letter-spacing: -0.02em;
    }
    .hero-meta {
      font-size: 10px;
      color: #cbd5e1;
      margin-bottom: 14px;
    }
    .provenance-strip {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 9.5px;
      color: #e2e8f0;
      margin-bottom: 14px;
    }
    .grid-5 { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
    .score-card {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 8px;
      padding: 10px;
      break-inside: avoid;
    }
    .score-label { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; }
    .score-val { font-size: 18px; font-weight: 700; color: #ffffff; margin: 2px 0 6px; }
    .bar-track { height: 4px; width: 100%; background: rgba(255, 255, 255, 0.15); border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; }
    h2 {
      font-size: 13px;
      font-weight: 700;
      margin: 18px 0 8px;
      padding-bottom: 5px;
      border-bottom: 1.5px solid #e2e8f0;
      color: #0f172a;
      letter-spacing: -0.01em;
    }
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 9999px;
      font-size: 8.5px;
      font-weight: 600;
    }
    .badge-measured { background: #dcfce7; color: #166534; }
    .badge-estimated { background: #fef3c7; color: #92400e; }
    .badge-unavailable { background: #f1f5f9; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 9.5px; }
    thead { display: table-header-group; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; color: #334155; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    tr { break-inside: avoid; }
    pre {
      background: #0f172a;
      color: #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 8.5px;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
      break-inside: avoid;
    }
    .page-break { page-break-before: always; }
    .footer-note {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 8.5px;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="hero">
    <div class="hero-eyebrow">SEO &amp; GEO Studio ${escapeHtml(APP_VERSION_LABEL)} · Executive Audit Report</div>
    <h1>${escapeHtml(snapshot.hostname)}</h1>
    <div class="hero-meta">
      Target URL: ${escapeHtml(snapshot.url)} · Audited: ${escapeHtml(new Date(snapshot.timestamp).toLocaleString())} · Latency: ${snapshot.latencyMs}ms
    </div>
    <div class="provenance-strip">
      <strong>Provenance Integrity:</strong> ${snapshot.provenanceCounts.measured} Measured · ${snapshot.provenanceCounts.estimated} Estimated · ${snapshot.provenanceCounts.unavailable} Unavailable.
      Live DOM layout metrics are never fabricated when absent in server-side HTML snapshots.
    </div>
    <div class="grid-5">
      <div class="score-card"><div class="score-label">Readiness</div><div class="score-val">${composite}/100</div>${scoreBar(composite)}</div>
      <div class="score-card"><div class="score-label">SEO</div><div class="score-val">${snapshot.scores.seo}/100</div>${scoreBar(snapshot.scores.seo)}</div>
      <div class="score-card"><div class="score-label">GEO / AI</div><div class="score-val">${snapshot.scores.geo}/100</div>${scoreBar(snapshot.scores.geo)}</div>
      <div class="score-card"><div class="score-label">Technical</div><div class="score-val">${snapshot.scores.technical}/100</div>${scoreBar(snapshot.scores.technical)}</div>
      <div class="score-card"><div class="score-label">Schema</div><div class="score-val">${snapshot.scores.schema}/100</div>${scoreBar(snapshot.scores.schema)}</div>
    </div>
  </div>

  <h2>1. Executive Action Roadmap (Priority Fixes)</h2>
  <table>
    <thead>
      <tr><th>Severity</th><th>Category</th><th>Finding &amp; Evidence</th><th>Recommended Fix</th><th>Provenance</th></tr>
    </thead>
    <tbody>
      ${topFixes.length === 0 ? `<tr><td colspan="5">No critical or warning issues detected.</td></tr>` : topFixes.map((f) => `
        <tr>
          <td><strong>${escapeHtml(f.severity.toUpperCase())}</strong></td>
          <td>${escapeHtml(f.category)}</td>
          <td><strong>${escapeHtml(f.title)}</strong><br/><span style="color:#475569">${escapeHtml(f.measured)}</span></td>
          <td>${escapeHtml(f.fix)}</td>
          <td>${provenanceBadge(f.provenance)}</td>
        </tr>`).join("")}
    </tbody>
  </table>

  <h2>2. On-Page &amp; SERP Pixel Analysis (580px / 920px Budget)</h2>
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
        <td><strong>Primary H1 &amp; Canonical</strong></td>
        <td>H1: ${escapeHtml(snapshot.serp.h1 || "(missing)")}</td>
        <td>Canonical: ${escapeHtml(snapshot.serp.canonical || "(missing)")}</td>
        <td>DOM ${provenanceBadge("measured")}</td>
      </tr>
    </tbody>
  </table>

  <div class="page-break"></div>

  <h2>3. GEO &amp; AI Search Readiness</h2>
  <p><strong>Citability Score:</strong> ${snapshot.geo.citabilityScore}/100 ${provenanceBadge("estimated")} · <strong>/llms.txt:</strong> ${snapshot.geo.llmsTxtFound ? "Detected" : "Not Found (Draft Generated)"} ${provenanceBadge("measured")}</p>
  <table>
    <thead><tr><th>AI Crawler</th><th>robots.txt Status</th><th>Provenance</th></tr></thead>
    <tbody>
      ${snapshot.geo.crawlers.map((c) => `<tr><td>${escapeHtml(c.bot)}</td><td>${escapeHtml(c.status)}</td><td>${provenanceBadge("measured")}</td></tr>`).join("")}
    </tbody>
  </table>
  <div style="font-size:9px;font-weight:600;color:#475569;margin-bottom:4px;">RECOMMENDED /llms.txt BLUEPRINT</div>
  <pre>${escapeHtml(snapshot.geo.llmsTxtDraft)}</pre>

  <h2>4. Structured Data (JSON-LD) Appendix</h2>
  <p><strong>Detected Types:</strong> ${snapshot.schema.detectedTypes.length > 0 ? escapeHtml(snapshot.schema.detectedTypes.join(", ")) : "None detected"} ${provenanceBadge("measured")}</p>
  <div style="font-size:9px;font-weight:600;color:#475569;margin-bottom:4px;">RECOMMENDED JSON-LD BLOCK</div>
  <pre>${escapeHtml(snapshot.schema.recommendedJsonLd)}</pre>

  <h2>5. Keyword &amp; Content Profile</h2>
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

  <div class="footer-note">
    Generated by SEO &amp; GEO Studio ${escapeHtml(APP_VERSION_LABEL)} · ${escapeHtml(snapshot.hostname)} · ${escapeHtml(new Date(snapshot.timestamp).toISOString())}
  </div>
</body>
</html>`;
}

export function triggerExecutivePdfDownload(snapshot: UnifiedAuditSnapshot): void {
  if (typeof window === "undefined") return;
  const html = buildExecutivePdfHtml(snapshot);
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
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
