"use client";

import React from "react";
import { analyzeRobotsTxt, generateLlmsTxt } from "@/core/v5/robots-llms-analyzer";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ModuleHandoffBar } from "@/components/workspace/ModuleHandoffBar";
import "@/core/v5/command-center-bridge";

const DEFAULT_ROBOTS = `User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

Sitemap: https://example.com/sitemap.xml`;

export default function AiReadinessStudioPage() {
  const [robotsInput, setRobotsInput] = React.useState(DEFAULT_ROBOTS);
  const [siteName, setSiteName] = React.useState("Example Brand");
  const [domain, setDomain] = React.useState("example.com");
  const [summary, setSummary] = React.useState(
    "Official product documentation, pricing, and technical guides."
  );
  const [copied, setCopied] = React.useState(false);

  const analysis = React.useMemo(() => analyzeRobotsTxt(robotsInput), [robotsInput]);
  const llmsOutput = React.useMemo(
    () => generateLlmsTxt({ siteName, domain, summary }),
    [siteName, domain, summary]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(llmsOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in non-secure context
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <span className="inline-flex items-center rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent">
            v5.0 Enterprise Engine · Measured
          </span>
          <h1 className="mt-1 text-2xl font-semibold text-text">
            AI-Readiness &amp; Robots / llms.txt Studio
          </h1>
          <p className="text-sm text-muted">
            Deterministic robots.txt AI-crawler audit and /llms.txt generator. Zero external LLM calls.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <div className="rounded-xl border border-border bg-surface px-4 py-2 text-right">
          <div className="text-xs text-muted">AI-Readiness Score</div>
          <div className="text-2xl font-bold text-text">{analysis.score}/100</div>
          </div>
        </div>
      </div>

      <ModuleHandoffBar url={`https://${domain}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-border bg-surface p-5">
          <h2 className="text-base font-semibold text-text">1. Paste robots.txt</h2>
          <textarea
            value={robotsInput}
            onChange={(e) => setRobotsInput(e.target.value)}
            rows={10}
            className="w-full rounded-lg border border-border bg-bg p-3 font-mono text-xs text-text focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <div className="grid grid-cols-3 gap-3 text-center text-xs">
            <div className="rounded-lg border border-border bg-bg p-2">
              <div className="text-muted">Sitemaps</div>
              <div className="mt-0.5 font-semibold text-text">{analysis.sitemaps.length}</div>
            </div>
            <div className="rounded-lg border border-border bg-bg p-2">
              <div className="text-muted">Allow Rules</div>
              <div className="mt-0.5 font-semibold text-text">{analysis.allowCount}</div>
            </div>
            <div className="rounded-lg border border-border bg-bg p-2">
              <div className="text-muted">Disallow Rules</div>
              <div className="mt-0.5 font-semibold text-text">{analysis.disallowCount}</div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-text">AI Crawler Eligibility</h3>
            <div className="divide-y divide-border rounded-lg border border-border bg-bg">
              {analysis.aiCrawlers.map((item) => (
                <div
                  key={item.bot}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-text">{item.bot}</span>
                    <span className="ml-2 text-muted">{item.matchedRule}</span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      item.allowed
                        ? "bg-accent/15 text-accent"
                        : "bg-surface text-muted border border-border"
                    }`}
                  >
                    {item.allowed ? "Allowed" : "Blocked"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-text">2. Generate /llms.txt</h2>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              {copied ? "Copied!" : "Copy llms.txt"}
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Site / Brand Name"
              className="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"
            />
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="example.com"
              className="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"
            />
          </div>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Concise site summary for AI agents"
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-xs text-text"
          />
          <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-bg p-3 font-mono text-xs text-text">
            {llmsOutput}
          </pre>
        </div>
      </div>
    </div>
  );
}
