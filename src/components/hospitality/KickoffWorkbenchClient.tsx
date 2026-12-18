"use client";

import * as React from "react";
import { Copy, Download, Globe, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/data/index";
import { PropertyRoutingBar } from "@/components/hospitality/PropertyRoutingBar";
import { QaGatePanel } from "@/components/hospitality/QaGatePanel";
import { queryOptionalLocalOllama, triggerBinaryDownload } from "@/core/hospitality/exporters";
import {
  extractHospitalityEntitiesFromHtml,
  prepareDiscoverySessionDeliverable,
} from "@/core/hospitality/onpage-local-engine";
import { useHospitalityStore } from "@/core/hospitality/store";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui/index";

export function KickoffWorkbenchClient() {
  const { activeProperty, datasets, updateActiveProperty, recordDeliverableExport } =
    useHospitalityStore();

  const [scraping, setScraping] = React.useState(false);
  const [scrapeMsg, setScrapeMsg] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [ollamaDraft, setOllamaDraft] = React.useState<{
    text: string;
    source: string;
  } | null>(null);
  const [ollamaLoading, setOllamaLoading] = React.useState(false);

  const deliverable = React.useMemo(
    () => prepareDiscoverySessionDeliverable(activeProperty, datasets),
    [activeProperty, datasets]
  );

  const handleLiveScrape = async () => {
    setScraping(true);
    setScrapeMsg(null);
    try {
      const targetUrl = activeProperty.domain.startsWith("http")
        ? activeProperty.domain
        : `https://${activeProperty.domain}`;
      const res = await fetch("/api/studio-crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: targetUrl }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        html?: string;
        title?: string;
        metaDescription?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setScrapeMsg(json.error ?? `Could not crawl ${targetUrl}. Populate entities manually or via /ingest.`);
        return;
      }
      const extracted = extractHospitalityEntitiesFromHtml(
        `${json.title ?? ""} ${json.metaDescription ?? ""} ${json.html ?? ""}`
      );
      updateActiveProperty({
        roomTypes: extracted.roomTypes.length > 0 ? extracted.roomTypes : activeProperty.roomTypes,
        fbOutlets: extracted.fbOutlets.length > 0 ? extracted.fbOutlets : activeProperty.fbOutlets,
        amenities: extracted.amenities.length > 0 ? extracted.amenities : activeProperty.amenities,
      });
      setScrapeMsg(
        `Extracted ${extracted.roomTypes.length} room types, ${extracted.fbOutlets.length} F&B outlets, and ${extracted.amenities.length} amenities.`
      );
    } catch {
      setScrapeMsg("Live crawl unavailable offline — deterministic entity extraction from /ingest remains active.");
    } finally {
      setScraping(false);
    }
  };

  const handleRunOllama = async () => {
    setOllamaLoading(true);
    try {
      const fallback = `Deterministic Kickoff Summary (${activeProperty.name}): Focus initial 90-day roadmap on ${activeProperty.locationCity} non-branded room, dining, and venue clusters (Vol >= 40) while establishing JSON-LD Hotel + Restaurant + FAQPage entity parity.`;
      const res = await queryOptionalLocalOllama(
        deliverable.gemPrompt ?? "",
        fallback,
        "qwen3.5:9b"
      );
      setOllamaDraft({ text: res.text, source: res.source });
    } finally {
      setOllamaLoading(false);
    }
  };

  const handleDownload = async () => {
    if (deliverable.qa.blocked) return;
    setExporting(true);
    try {
      const bytes = await deliverable.buildBinary();
      triggerBinaryDownload(
        deliverable.filename,
        bytes,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      recordDeliverableExport(1, deliverable.deliverableId, deliverable.filename, deliverable.qa.status);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kickoff & Discovery Session (/kickoff — Task #1)"
        description="Scrape property & comp set entities, edit verified room/F&B/amenity facts, copy the Prep Work Gemini Gem prompt bundle, and export the Discovery DOCX."
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={scraping}
              icon={<Globe className="h-4 w-4" />}
              onClick={() => void handleLiveScrape()}
            >
              Live Crawl Target URL
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={exporting}
              disabled={deliverable.qa.blocked}
              icon={<Download className="h-4 w-4" />}
              onClick={() => void handleDownload()}
            >
              Export DOCX ({deliverable.filename})
            </Button>
          </div>
        }
      />

      <PropertyRoutingBar />

      {scrapeMsg && (
        <div className="rounded-sm border border-border bg-surface-2 px-3 py-2 text-caption text-text">
          {scrapeMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="shadow-specular">
          <CardHeader>
            <CardTitle>Verified Hospitality Entity Editor</CardTitle>
            <CardDescription>
              Zero silent fabrication: only verified rooms, dining outlets, and amenities enter deliverables.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-caption font-medium text-text-muted">Destination Market / City</label>
              <Input
                value={activeProperty.locationCity}
                onChange={(e) => updateActiveProperty({ locationCity: e.target.value })}
              />
            </div>
            <div>
              <label className="text-caption font-medium text-text-muted">
                Room &amp; Suite Categories (comma-separated)
              </label>
              <Input
                placeholder="e.g. King Harbor Suite, Deluxe Double Queen, Penthouse"
                value={activeProperty.roomTypes.join(", ")}
                onChange={(e) =>
                  updateActiveProperty({
                    roomTypes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                  })
                }
              />
            </div>
            <div>
              <label className="text-caption font-medium text-text-muted">
                F&amp;B / Dining Outlets (comma-separated)
              </label>
              <Input
                placeholder="e.g. Signature Seafood Grille, Rooftop Raw Bar"
                value={activeProperty.fbOutlets.join(", ")}
                onChange={(e) =>
                  updateActiveProperty({
                    fbOutlets: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                  })
                }
              />
            </div>
            <div>
              <label className="text-caption font-medium text-text-muted">
                Amenities &amp; Event Spaces (comma-separated)
              </label>
              <Input
                placeholder="e.g. Full-Service Spa, Waterfront Wedding Ballroom, Pet-Friendly"
                value={activeProperty.amenities.join(", ")}
                onChange={(e) =>
                  updateActiveProperty({
                    amenities: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                  })
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-specular">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Prep Work Gemini Gem Prompt Bundle</CardTitle>
                <CardDescription>
                  $0 copy-paste prompt grounded in verified property entities + optional local Ollama (qwen3.5:9b).
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={ollamaLoading}
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                  onClick={() => void handleRunOllama()}
                >
                  Run Local Draft
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={() => {
                    void navigator.clipboard?.writeText(deliverable.gemPrompt ?? "");
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                >
                  {copied ? "Copied" : "Copy GEM Prompt"}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-surface-2 p-3 font-mono text-caption text-text">
              {deliverable.gemPrompt}
            </pre>
            {ollamaDraft && (
              <div className="rounded-sm border border-border bg-surface-2 p-3 text-caption text-text">
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant="brand">{ollamaDraft.source}</Badge>
                  <span className="text-text-muted">Zero Paid API Egress</span>
                </div>
                <p>{ollamaDraft.text}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <QaGatePanel qa={deliverable.qa} />
    </div>
  );
}
