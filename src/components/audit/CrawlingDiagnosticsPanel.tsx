"use client";

import * as React from "react";
import { CheckCircle2, Globe, Network, ShieldAlert, XCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { AnimatedNumber, Reveal, Spotlight } from "@/components/motion";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/index";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS, STAGGER_CONFIG } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

interface CrawlingDiagnosticsPanelProps {
  report: FullWebsiteAuditReport | null;
}

interface TreeNode {
  id: string;
  label: string;
  depth: number;
  x: number;
  y: number;
  parentId?: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export function CrawlingDiagnosticsPanel({ report }: CrawlingDiagnosticsPanelProps) {
  const prefersReduced = useReducedMotion();
  const [hoveredNodeId, setHoveredNodeId] = React.useState<string | null>(null);

  const funnelStages = React.useMemo(() => {
    if (!report) {
      return [
        { id: "discovered", label: "Links Discovered", value: 0, pct: 0, tone: "bg-notice" },
        { id: "crawled", label: "Pages Fetched", value: 0, pct: 0, tone: "bg-accent-2" },
        { id: "indexable", label: "Indexable (200 OK)", value: 0, pct: 0, tone: "bg-brand" },
        { id: "canonical", label: "Self-Canonicalized", value: 0, pct: 0, tone: "bg-success" },
      ];
    }
    const discovered = Math.max(
      1,
      report.crawlability.totalInternalLinksDiscovered + report.crawlability.discoveredSitemaps.length + 1,
    );
    const fetched = report.technicalHealth.statusCode > 0 ? 1 : 0;
    const indexable = report.crawlability.isIndexable ? 1 : 0;
    const canonical = report.crawlability.isCanonicalSelfReferencing ? 1 : 0;

    return [
      { id: "discovered", label: "Links Discovered", value: discovered, pct: 100, tone: "bg-notice" },
      {
        id: "crawled",
        label: "Crawl Entry Verified",
        value: fetched,
        pct: Math.max(22, Math.min(100, Math.round((fetched / Math.max(1, fetched)) * 84))),
        tone: "bg-accent-2",
      },
      {
        id: "indexable",
        label: "Indexable Status",
        value: indexable,
        pct: indexable ? 72 : 18,
        tone: indexable ? "bg-brand" : "bg-warning",
      },
      {
        id: "canonical",
        label: "Canonical Aligned",
        value: canonical,
        pct: canonical ? 64 : 16,
        tone: canonical ? "bg-success" : "bg-warning",
      },
    ];
  }, [report]);

  const statusChecks = React.useMemo(() => {
    const robotsOk = Boolean(report?.crawlability.hasRobotsTxt);
    const sitemapOk = (report?.crawlability.discoveredSitemaps.length ?? 0) > 0;
    const indexOk = Boolean(report?.crawlability.isIndexable);
    const canonicalOk = Boolean(report?.crawlability.isCanonicalSelfReferencing);
    const llmsOk =
      report?.geoAudit?.llmsTxt.httpStatus === 200 ||
      report?.geoAudit?.llmsTxt.status === "present";

    return [
      {
        label: "robots.txt",
        ok: robotsOk,
        detail: robotsOk ? "Found at origin" : "Missing or unreachable",
      },
      {
        label: "XML Sitemap",
        ok: sitemapOk,
        detail: sitemapOk
          ? `${report?.crawlability.discoveredSitemaps.length ?? 1} sitemap(s) declared`
          : "No sitemap discovered",
      },
      {
        label: "Indexability",
        ok: indexOk,
        detail: indexOk ? "Allow index & follow" : "Blocked by noindex or HTTP error",
      },
      {
        label: "Canonical Tag",
        ok: canonicalOk,
        detail: canonicalOk ? "Self-referencing canonical" : "Missing or mismatched canonical",
      },
      {
        label: "llms.txt (AI)",
        ok: llmsOk,
        detail: llmsOk ? "Accessible to AI crawlers" : "Not published at /llms.txt",
      },
    ];
  }, [report]);

  const treeNodes = React.useMemo<TreeNode[]>(() => {
    const domain = report?.domain || "example.com";
    const hasRobots = Boolean(report?.crawlability.hasRobotsTxt);
    const hasSitemap = (report?.crawlability.discoveredSitemaps.length ?? 0) > 0;
    const isIndexable = Boolean(report?.crawlability.isIndexable);
    const hasSchema = (report?.schemaValidation.schemasDetected.length ?? 0) > 0;
    const internalLinks = report?.crawlability.totalInternalLinksDiscovered ?? 0;

    return [
      {
        id: "root",
        label: domain,
        depth: 0,
        x: 160,
        y: 30,
        status: isIndexable ? "pass" : "fail",
        detail: `HTTP ${report?.technicalHealth.statusCode ?? "—"} · Entry origin`,
      },
      {
        id: "robots",
        label: "/robots.txt",
        depth: 1,
        x: 68,
        y: 102,
        parentId: "root",
        status: hasRobots ? "pass" : "warn",
        detail: hasRobots ? "Crawl directives verified" : "No robots.txt detected",
      },
      {
        id: "sitemap",
        label: "/sitemap.xml",
        depth: 1,
        x: 252,
        y: 102,
        parentId: "root",
        status: hasSitemap ? "pass" : "warn",
        detail: hasSitemap ? "XML sitemap discovered" : "No XML sitemap listed",
      },
      {
        id: "canonical",
        label: "Canonical",
        depth: 2,
        x: 52,
        y: 174,
        parentId: "robots",
        status: report?.crawlability.isCanonicalSelfReferencing ? "pass" : "warn",
        detail: report?.crawlability.canonicalUrl || "No canonical tag found",
      },
      {
        id: "links",
        label: `${internalLinks} Links`,
        depth: 2,
        x: 160,
        y: 174,
        parentId: "root",
        status: internalLinks > 0 ? "pass" : "warn",
        detail: `${internalLinks} internal links discovered on entry page`,
      },
      {
        id: "schema",
        label: hasSchema ? "JSON-LD" : "No Schema",
        depth: 2,
        x: 268,
        y: 174,
        parentId: "sitemap",
        status: hasSchema ? "pass" : "warn",
        detail: hasSchema
          ? report?.schemaValidation.schemasDetected.join(", ") || "Structured data active"
          : "No JSON-LD blocks detected",
      },
    ];
  }, [report]);

  const hoveredNode = treeNodes.find((n) => n.id === hoveredNodeId) ?? treeNodes[0];

  return (
    <Reveal className="grid gap-4 lg:grid-cols-3">
      {/* 1. Animated Crawl-Depth Funnel */}
      <Card className="overflow-hidden">
        <Spotlight className="h-full">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-brand" aria-hidden="true" />
                Crawl Depth Funnel
              </CardTitle>
              <CardDescription>Discovery to canonical indexability flow</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3.5">
            {funnelStages.map((stage, idx) => (
              <div key={stage.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-caption">
                  <span className="font-medium text-text">{stage.label}</span>
                  <span className="nums font-semibold text-text">
                    <AnimatedNumber value={stage.value} />
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <motion.div
                    initial={prefersReduced ? { width: `${stage.pct}%` } : { width: "0%" }}
                    animate={{ width: `${stage.pct}%` }}
                    transition={{
                      duration: MOTION_DURATIONS.sequence,
                      delay: STAGGER_CONFIG.cappedDelay(idx),
                      ease: MOTION_EASINGS.reveal,
                    }}
                    className={cn("h-full rounded-full", stage.tone)}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Spotlight>
      </Card>

      {/* 2. Site-Structure Node Graph */}
      <Card className="overflow-hidden">
        <Spotlight className="h-full">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Network className="h-4 w-4 text-accent-2" aria-hidden="true" />
                Site Crawl Graph
              </CardTitle>
              <CardDescription>Nodes fade in by depth; hover to inspect</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-sm border border-border bg-surface-2/70 p-2">
              <svg viewBox="0 0 320 205" className="h-44 w-full" role="img" aria-label="Crawl structure node graph">
                {treeNodes.map((node) => {
                  if (!node.parentId) return null;
                  const parent = treeNodes.find((p) => p.id === node.parentId);
                  if (!parent) return null;
                  const highlighted = hoveredNodeId === node.id || hoveredNodeId === parent.id;
                  return (
                    <motion.line
                      key={`edge-${parent.id}-${node.id}`}
                      x1={parent.x}
                      y1={parent.y + 14}
                      x2={node.x}
                      y2={node.y - 14}
                      stroke={highlighted ? "rgb(var(--brand))" : "rgb(var(--border-strong))"}
                      strokeWidth={highlighted ? 2 : 1.25}
                      initial={prefersReduced ? { opacity: 0.9 } : { opacity: 0 }}
                      animate={{ opacity: 0.9 }}
                      transition={{
                        duration: MOTION_DURATIONS.component,
                        delay: node.depth * 0.14,
                      }}
                    />
                  );
                })}
                {treeNodes.map((node) => {
                  const active = hoveredNodeId === node.id;
                  const fillTone =
                    node.status === "pass"
                      ? "rgb(var(--success) / 0.16)"
                      : node.status === "warn"
                        ? "rgb(var(--warning) / 0.18)"
                        : "rgb(var(--error) / 0.18)";
                  const strokeTone =
                    active
                      ? "rgb(var(--brand))"
                      : node.status === "pass"
                        ? "rgb(var(--success))"
                        : node.status === "warn"
                          ? "rgb(var(--warning))"
                          : "rgb(var(--error))";
                  return (
                    <motion.g
                      key={node.id}
                      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: active ? 1.06 : 1 }}
                      transition={{
                        ...MOTION_SPRINGS.interactive,
                        delay: node.depth * 0.15,
                      }}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onFocus={() => setHoveredNodeId(node.id)}
                      tabIndex={0}
                      className="cursor-pointer outline-none"
                    >
                      <rect
                        x={node.x - 42}
                        y={node.y - 14}
                        width={84}
                        height={28}
                        rx={8}
                        fill={fillTone}
                        stroke={strokeTone}
                        strokeWidth={active ? 2 : 1.25}
                      />
                      <text
                        x={node.x}
                        y={node.y + 4}
                        textAnchor="middle"
                        className="fill-text text-[10px] font-medium"
                      >
                        {node.label.length > 13 ? `${node.label.slice(0, 12)}…` : node.label}
                      </text>
                    </motion.g>
                  );
                })}
              </svg>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-caption">
              <span className="font-medium text-text">{hoveredNode?.label}</span>
              <span className="truncate text-text-muted">{hoveredNode?.detail}</span>
            </div>
          </CardContent>
        </Spotlight>
      </Card>

      {/* 3. robots.txt & Sitemap Status Panel */}
      <Card className="overflow-hidden">
        <Spotlight className="h-full">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-success" aria-hidden="true" />
                Crawl &amp; Index Directives
              </CardTitle>
              <CardDescription>robots.txt, XML sitemaps, canonicals, and AI rules</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {statusChecks.map((check, idx) => (
              <motion.div
                key={check.label}
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{
                  duration: MOTION_DURATIONS.component,
                  delay: STAGGER_CONFIG.cappedDelay(idx),
                  ease: MOTION_EASINGS.reveal,
                }}
                className="flex items-center justify-between gap-2 rounded-sm border border-border bg-surface-2/60 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {check.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className="text-caption font-semibold text-text">{check.label}</p>
                    <p className="truncate text-caption text-text-muted">{check.detail}</p>
                  </div>
                </div>
                <Badge variant={check.ok ? "success" : "warning"}>
                  {check.ok ? "Passed" : "Review"}
                </Badge>
              </motion.div>
            ))}
          </CardContent>
        </Spotlight>
      </Card>
    </Reveal>
  );
}
