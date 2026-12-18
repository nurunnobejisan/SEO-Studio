"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import {
  InlineAlert,
  PageHeader,
  PanelCard,
  ScoreRing,
  StatusIcon,
} from "@/components/data/index";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Input, Textarea } from "@/components/ui/index";
import {
  QUICK_AUDIT_FORMULA_TEXT,
  runQuickOnPageAudit,
  type QuickAuditReport,
} from "@/core/tools/quick-audit";
import { runAudit } from "@/core/auditRunner";
import type { AuditReport } from "@/core/auditTypes";
import { exportReportAsJson, exportReportAsMarkdown } from "@/core/reportExporter";
import { validatePublicAuditUrl } from "@/lib/security/crawl-validator";
import { ToolOutputActions } from "./ToolActions";

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>The Nines Hotel | Downtown Portland Luxury Accommodations</title>
    <meta name="description" content="Explore boutique rooms, rooftop dining, and downtown Portland event venues at The Nines Hotel near Pioneer Courthouse Square." />
    <link rel="canonical" href="https://www.thenines.com/" />
    <meta property="og:title" content="The Nines Hotel Portland" />
    <meta property="og:description" content="Boutique accommodations in downtown Portland, OR." />
    <meta property="og:image" content="https://www.thenines.com/hero.jpg" />
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Hotel","name":"The Nines Hotel","url":"https://www.thenines.com/"}</script>
  </head>
  <body>
    <header><a href="/rooms">Rooms</a> <a href="/dining">Dining</a> <a href="https://example.org/guide">City Guide</a></header>
    <main>
      <h1>Downtown Portland Luxury Hotel</h1>
      <h2>Accommodations</h2>
      <img src="/suite.jpg" alt="King suite overlooking downtown Portland" />
      <img src="/lobby.jpg" />
    </main>
  </body>
</html>`;

export function QuickAuditTool() {
  const { activeProperty } = useWorkspace();

  const [htmlInput, setHtmlInput] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [baseTouched, setBaseTouched] = React.useState(false);
  const [fetchingLive, setFetchingLive] = React.useState(false);
  const [fetchError, setFetchError] = React.useState<string | null>(null);

  const handleFetchLiveHtml = async () => {
    const check = validatePublicAuditUrl(baseUrl);
    if (!check.ok) {
      setFetchError(check.reason);
      return;
    }
    setFetchError(null);
    setFetchingLive(true);
    setBaseUrl(check.normalizedUrl);
    try {
      const res = await fetch("/api/studio-crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: check.normalizedUrl, includeHtml: true }),
      });
      const json = (await res.json()) as { ok?: boolean; html?: string; finalUrl?: string; error?: string };
      if (!res.ok || !json.html) {
        setFetchError(
          json.error ?? "Target site blocked automated fetch. Paste rendered HTML below instead."
        );
        return;
      }
      if (json.finalUrl) setBaseUrl(json.finalUrl);
      setHtmlInput(json.html);
    } catch {
      setFetchError("Network error while fetching URL. Paste rendered HTML below instead.");
    } finally {
      setFetchingLive(false);
    }
  };

  React.useEffect(() => {
    if (!baseTouched && activeProperty.url.trim()) {
      setBaseUrl(activeProperty.url.trim());
    }
  }, [activeProperty.url, baseTouched]);

  const report = React.useMemo<QuickAuditReport | null>(() => {
    if (!htmlInput.trim()) return null;
    if (typeof DOMParser === "undefined") return null;
    return runQuickOnPageAudit(htmlInput, { baseUrl: baseUrl.trim() || undefined });
  }, [htmlInput, baseUrl]);

  const [banglaReport, setBanglaReport] = React.useState<AuditReport | null>(null);

  React.useEffect(() => {
    if (!htmlInput.trim()) {
      setBanglaReport(null);
      return;
    }
    let cancelled = false;
    void runAudit({
      url: baseUrl.trim() || "https://example.com/",
      source: "web-app",
      html: htmlInput,
    }).then((result) => {
      if (!cancelled) setBanglaReport(result);
    });
    return () => {
      cancelled = true;
    };
  }, [htmlInput, baseUrl]);

  const banglaMarkdownReport = React.useMemo(
    () => (banglaReport ? exportReportAsMarkdown(banglaReport) : ""),
    [banglaReport],
  );

  const banglaJsonReport = React.useMemo(
    () => (banglaReport ? exportReportAsJson(banglaReport) : ""),
    [banglaReport],
  );

  const markdownReport = React.useMemo(() => {
    if (!report) return "";
    const lines = [
      `# Quick On-Page Audit (${report.score}/100)`,
      `Formula: ${report.formula}`,
      `Pass: ${report.summary.passCount} | Warn: ${report.summary.warnCount} | Fail: ${report.summary.failCount}`,
      `Links: ${report.summary.internalLinks} internal, ${report.summary.externalLinks} external`,
      "",
      ...report.checks.map(
        (c) => `- [${c.status.toUpperCase()}] ${c.label} (weight ${c.weight}, earned ${c.earned}): ${c.details} Fix: ${c.fix}`
      ),
    ];
    return lines.join("\n");
  }, [report]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Basic On-Page Audit"
        description="Client-side HTML inspection with DOMParser: pixel budgets, headings, alt text, schema JSON, OG tags, and links."
                meta={<Badge variant="brand">Deterministic · No Crawling</Badge>}
        primaryAction={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setHtmlInput(SAMPLE_HTML);
                if (!baseUrl) setBaseUrl("https://www.thenines.com/");
              }}
            >
              Load sample HTML
            </Button>
            {htmlInput && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setHtmlInput("")}
                icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Clear
              </Button>
            )}
          </div>
        }
      />

      <InlineAlert
        variant="notice"
        title="Need crawl-based checks across every page on your domain?"
        description="This tool inspects pasted HTML only (zero server cost). Run the Full 11-Dimension Audit for live HTTP status codes, XML sitemaps, duplicate content, and Core Web Vitals."
        action={
          <Button variant="secondary" size="sm" asChild>
            <Link href="/audit" className="inline-flex items-center gap-1.5">
              Open Full 11-Dimension Audit
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-5">
          <PanelCard
            title="Pasted HTML Input"
            subtitle="Parsed locally in your browser using DOMParser — nothing is sent to a server."
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Input
                  label="Target or Base URL (fetch live HTML or classify links)"
                  type="url"
                  placeholder="https://www.example.com/"
                  value={baseUrl}
                  onChange={(e) => {
                    setBaseTouched(true);
                    setBaseUrl(e.target.value);
                    if (fetchError) setFetchError(null);
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-caption text-text-muted">
                    Fetch live page HTML via SSRF-safe crawler, or paste DOM source below.
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={fetchingLive}
                    onClick={() => void handleFetchLiveHtml()}
                  >
                    Fetch Live HTML
                  </Button>
                </div>
                {fetchError && (
                  <InlineAlert
                    variant="error"
                    title="Could not fetch URL"
                    description={fetchError}
                  />
                )}
              </div>
              <Textarea
                label="Raw HTML Document"
                rows={16}
                placeholder="<!doctype html><html lang='en'><head><title>...</title></head><body>...</body></html>"
                value={htmlInput}
                onChange={(e) => setHtmlInput(e.target.value)}
                className="font-mono text-caption"
              />
            </div>
          </PanelCard>
        </div>

        <div className="space-y-5 xl:col-span-7">
          <PanelCard
            title="Audit Score & Summary"
            actions={
              <ToolOutputActions
                content={markdownReport}
                filename="quick-onpage-audit.md"
                mimeType="text/markdown;charset=utf-8"
                copyLabel="Copy report"
                downloadLabel="Download MD"
                disabled={!report}
              />
            }
          >
            {!report ? (
              <p className="py-8 text-center text-body text-text-muted">
                Paste HTML on the left (or load sample HTML) to run all 12 deterministic checks.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <ScoreRing
                    score={report.score}
                    label="On-Page Score"
                    subtitle="Weighted ratio across 12 on-page checks"
                  />
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-sm border border-border bg-surface-2/60 px-3 py-2">
                      <p className="nums text-heading text-success-fg">{report.summary.passCount}</p>
                      <p className="text-caption text-text-muted">Pass</p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-2/60 px-3 py-2">
                      <p className="nums text-heading text-warning-fg">{report.summary.warnCount}</p>
                      <p className="text-caption text-text-muted">Warn</p>
                    </div>
                    <div className="rounded-sm border border-border bg-surface-2/60 px-3 py-2">
                      <p className="nums text-heading text-error-fg">{report.summary.failCount}</p>
                      <p className="text-caption text-text-muted">Fail</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-sm border border-border bg-surface-2/40 px-3 py-2 text-caption text-text-muted">
                  <span className="font-medium text-text">Scoring formula:</span>{" "}
                  <span className="font-mono">{QUICK_AUDIT_FORMULA_TEXT}</span>{" "}
                  (<span className="nums">{report.totalEarned} / {report.totalWeight}</span> pts)
                </div>

                <div className="flex flex-wrap items-center gap-3 text-caption text-text-muted">
                  <Badge variant="neutral">H1 count: {report.summary.h1Count}</Badge>
                  <Badge variant="neutral">
                    Images: {report.summary.totalImages} ({report.summary.missingAltImages} missing alt)
                  </Badge>
                  <Badge variant="neutral">
                    JSON-LD blocks: {report.summary.jsonLdCount}
                  </Badge>
                  <Badge variant="neutral">
                    Internal links: {report.summary.internalLinks}
                  </Badge>
                  <Badge variant="neutral">
                    External links: {report.summary.externalLinks}
                  </Badge>
                </div>
              </div>
            )}
          </PanelCard>

          {report && (
            <PanelCard title="12 On-Page Checks">
              <ul className="space-y-2.5">
                {report.checks.map((check) => {
                  const statusTone =
                    check.status === "pass"
                      ? "success"
                      : check.status === "warn"
                        ? "warning"
                        : "error";
                  return (
                    <li
                      key={check.id}
                      className="rounded-sm border border-border bg-surface-2/40 p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div className="pt-0.5">
                            <StatusIcon status={statusTone} />
                          </div>
                          <div>
                            <p className="text-body font-medium text-text">{check.label}</p>
                            <p className="text-caption text-text-muted">{check.details}</p>
                            {check.status !== "pass" && (
                              <p className="mt-1 text-caption text-text">
                                <span className="font-medium">Fix:</span> {check.fix}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="nums text-caption text-text-muted">
                            {check.earned}/{check.weight}
                          </span>
                          <Badge variant={statusTone}>{check.status}</Badge>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </PanelCard>
          )}

          {banglaReport && (
            <PanelCard
              title="Bangla & Multilingual SEO / GEO Pack"
              subtitle="Transparent rules-based and interpretive checks (lang, Bijoy encoding, Unicode NFC, grapheme budgets, hreflang, GEO readiness)."
              actions={
                <div className="flex items-center gap-2">
                  <ToolOutputActions
                    content={banglaMarkdownReport}
                    filename="bangla-multilingual-audit.md"
                    mimeType="text/markdown;charset=utf-8"
                    copyLabel="Copy MD"
                    downloadLabel="Download MD"
                    disabled={!banglaReport}
                  />
                  <ToolOutputActions
                    content={banglaJsonReport}
                    filename="bangla-multilingual-audit.json"
                    mimeType="application/json;charset=utf-8"
                    copyLabel="Copy JSON"
                    downloadLabel="Download JSON"
                    disabled={!banglaReport}
                  />
                </div>
              }
            >
              {banglaReport.error ? (
                <InlineAlert
                  variant="warning"
                  title={banglaReport.error.code}
                  description={`${banglaReport.error.message} ${banglaReport.error.suggestedAction}`}
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-caption text-text-muted">
                    <Badge variant="success">Passed: {banglaReport.summary.passed}</Badge>
                    <Badge variant="error">Failed: {banglaReport.summary.failed}</Badge>
                    <Badge variant="warning">Warnings: {banglaReport.summary.warnings}</Badge>
                    <Badge variant="neutral">Rules-based: {banglaReport.summary.rulesBasedCount}</Badge>
                    <Badge variant="brand">Interpretive: {banglaReport.summary.interpretiveCount}</Badge>
                  </div>

                  <ul className="space-y-2.5">
                    {banglaReport.findings.map((finding) => {
                      const badgeTone =
                        finding.status === "pass"
                          ? "success"
                          : finding.status === "warning"
                            ? "warning"
                            : finding.status === "fail"
                              ? "error"
                              : "neutral";
                      const iconStatus = badgeTone === "neutral" ? "notice" : badgeTone;
                      return (
                        <li
                          key={finding.id}
                          className="rounded-sm border border-border bg-surface-2/40 p-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              <div className="pt-0.5">
                                <StatusIcon status={iconStatus} />
                              </div>
                              <div>
                                <p className="text-body font-medium text-text">{finding.title}</p>
                                <p className="text-caption text-text-muted">{finding.evidence}</p>
                                {finding.status !== "pass" && (
                                  <p className="mt-1 text-caption text-text">
                                    <span className="font-medium">Fix:</span> {finding.howToFix}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Badge variant={finding.basis === "rules-based" ? "neutral" : "brand"}>
                                {finding.basis}
                              </Badge>
                              <Badge variant={badgeTone}>{finding.status}</Badge>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <p className="text-caption text-text-muted">{banglaReport.disclaimer}</p>
                </div>
              )}
            </PanelCard>
          )}
        </div>
      </div>
    </div>
  );
}
