"use client";

import * as React from "react";
import { Map, Play } from "lucide-react";
import { DataTable, FilterTabs, InlineAlert, KpiTile, PageHeader } from "@/components/data/index";
import { CrawlPulseScene } from "@/components/motion/TelemetryScenes";
import { useWorkspace } from "@/components/shell/WorkspaceContext";
import { Badge, Button, Input } from "@/components/ui/index";

/** Test-only sample target; no live hotel site is fetched by the suite. */
export const ARRIVE_SAMPLE_URL = "https://www.arrivehotels.com/sitemap.xml";
export const SITEMAP_PROGRESS_STEPS = [
  "Fetching sitemap index…",
  "Parsing child sitemaps…",
  "Categorizing URLs…",
] as const;
export const SITEMAP_TIMEOUT_MS = 55_000;

interface DiscoveredUrl {
  url: string;
  category: string;
  depth: number;
  isHttps: boolean;
  hasTrailingSlash: boolean;
}

interface SitemapCategory {
  name: string;
  count: number;
  urls: string[];
}

interface SitemapAuditResult {
  success: boolean;
  sitemapUrl: string;
  totalUrls: number;
  categories: SitemapCategory[];
  discoveredUrls: DiscoveredUrl[];
  healthScore: number;
  issues: string[];
}

export function SitemapAuditClient() {
  const { activeProperty } = useWorkspace();
  const [sitemapInput, setSitemapInput] = React.useState(
    activeProperty.url ? `${activeProperty.url.replace(/\/+$/, "")}/sitemap.xml` : ""
  );
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<SitemapAuditResult | null>(null);
  const [selectedCategory, setSelectedCategory] = React.useState("All");
  const [progressStep, setProgressStep] = React.useState(0);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const controllerRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    if (activeProperty.url && !sitemapInput) {
      setSitemapInput(`${activeProperty.url.replace(/\/+$/, "")}/sitemap.xml`);
    }
  }, [activeProperty.url, sitemapInput]);

  function cancelAudit() {
    if (controllerRef.current) {
      setError("Sitemap audit cancelled.");
      controllerRef.current.abort();
    }
  }

  async function runAudit(overrideUrl?: string) {
    const target = (overrideUrl ?? sitemapInput).trim();
    if (!target) {
      setError("Enter a sitemap URL or website domain.");
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    let timedOut = false;
    const startedAt = Date.now();
    setLoading(true);
    setError(null);
    setResult(null);
    setProgressStep(0);
    setElapsedSeconds(0);

    // Vercel Hobby functions cap at 60 s; give up at 55 s with a clear message.
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setElapsedSeconds(Math.floor(elapsed / 1000));
      setProgressStep(Math.min(SITEMAP_PROGRESS_STEPS.length - 1, Math.floor(elapsed / 4000)));
      if (elapsed >= SITEMAP_TIMEOUT_MS) {
        timedOut = true;
        setError(`Sitemap audit timed out after ${Math.round(SITEMAP_TIMEOUT_MS / 1000)} seconds. Try a smaller sitemap.`);
        controller.abort();
      }
    }, 1000);

    try {
      const res = await fetch("/api/sitemap-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok || data.error) {
        throw new Error(data.error || "Failed to inspect sitemap.");
      }
      setResult(data as SitemapAuditResult);
      setSelectedCategory("All");
    } catch (err) {
      if (!timedOut && !controller.signal.aborted) {
        setError((err as Error).message);
      }
    } finally {
      window.clearInterval(timer);
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  }

  const filteredUrls = React.useMemo(() => {
    if (!result) return [];
    if (selectedCategory === "All") return result.discoveredUrls;
    return result.discoveredUrls.filter((u) => u.category === selectedCategory);
  }, [result, selectedCategory]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="XML Sitemap Audit"
        description="Discover sitemap URLs, verify HTTPS & trailing-slash consistency, and categorize pages."
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Website Audit", href: "/audit" },
          { label: "XML Sitemap" },
        ]}
        primaryAction={
          <Button
            variant="primary"
            loading={loading}
            onClick={() => void runAudit()}
            icon={<Play className="h-4 w-4" aria-hidden="true" />}
          >
            Inspect sitemap
          </Button>
        }
      />

      <div className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <Input
          label="Sitemap or Property URL"
          type="url"
          value={sitemapInput}
          onChange={(e) => setSitemapInput(e.target.value)}
          placeholder="https://www.example.com/sitemap.xml"
        />
        <Button
          variant="secondary"
          className="shrink-0"
          onClick={() => {
            setSitemapInput(ARRIVE_SAMPLE_URL);
            void runAudit(ARRIVE_SAMPLE_URL);
          }}
        >
          Sample: Arrive
        </Button>
      </div>

      {error && (
        <InlineAlert
          variant="error"
          title="Sitemap audit failed"
          description={error}
          onRetry={() => void runAudit()}
        />
      )}

      {loading && (
        <div role="status" aria-live="polite">
          <CrawlPulseScene
            active
            label={SITEMAP_PROGRESS_STEPS[progressStep]}
            sublabel={`Elapsed ${elapsedSeconds}s · maximum 55s (Vercel Hobby limit)`}
          />
          <Button variant="secondary" className="mt-3" onClick={cancelAudit}>
            Cancel
          </Button>
        </div>
      )}

      {result && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Total URLs" value={result.totalUrls} />
            <KpiTile label="Health score" value={result.healthScore} suffix="%" />
            <KpiTile label="Categories" value={result.categories.length} />
            <KpiTile label="Issues" value={result.issues.length} />
          </div>

          {result.issues.length > 0 && (
            <InlineAlert
              variant="warning"
              title="Sitemap structural observations"
              description={result.issues.join(" · ")}
            />
          )}

          <FilterTabs
            value={selectedCategory}
            onChange={setSelectedCategory}
            options={[
              { id: "All", label: "All URLs", count: result.discoveredUrls.length },
              ...result.categories.map((cat) => ({ id: cat.name, label: cat.name, count: cat.count })),
            ]}
          />
        </>
      )}

      <DataTable
        data={filteredUrls}
        loading={loading}
        emptyTitle="No sitemap loaded"
        emptyDescription="Enter a /sitemap.xml URL above and click Inspect sitemap to analyze discovered pages."
        emptyAction={
          <Button variant="primary" size="sm" icon={<Map className="h-4 w-4" />} onClick={() => void runAudit()}>
            Inspect sitemap
          </Button>
        }
        columns={[
          {
            accessorKey: "url",
            header: "Discovered URL",
            cell: ({ row }) => (
              <span className="block max-w-md truncate font-mono text-caption text-text">{row.original.url}</span>
            ),
          },
          {
            accessorKey: "category",
            header: "Category",
            cell: ({ row }) => <Badge variant="neutral">{row.original.category}</Badge>,
          },
          {
            accessorKey: "depth",
            header: "Depth",
            cell: ({ row }) => <span className="nums">{row.original.depth}</span>,
          },
          {
            accessorKey: "isHttps",
            header: "Protocol",
            cell: ({ row }) => (
              <Badge variant={row.original.isHttps ? "success" : "error"}>
                {row.original.isHttps ? "HTTPS" : "HTTP"}
              </Badge>
            ),
          },
        ]}
      />
    </div>
  );
}
