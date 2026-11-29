"use client";

import * as React from "react";
import { apiFetch } from "@/lib/api";
import { PageHeader, KpiTile, InlineAlert } from "@/components/data/index";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/index";

type AiMode = "self" | "deterministic";
type AdapterMode = "off" | "shadow" | "canary" | "on";
type Source = "own-model" | "deterministic";

interface Health {
  ok: boolean;
  green: boolean;
  checkedAt: string;
  latencyMs: number | null;
  endpoint: string;
  modelServable: boolean | null;
  reason?: string;
}

interface StatusResponse {
  mode: AiMode;
  adapterMode: AdapterMode;
  model: string;
  endpointHost: string | null;
  configured: boolean;
  health: Health;
  lastLatencyMs: number | null;
  statusLabel: string;
  sourceBadge: "Own model" | "Deterministic";
}

interface TestResponse {
  ok: boolean;
  source: Source;
  badge: "Own model" | "Deterministic";
  text: string;
  latencyMs: number;
  statusLabel: string;
}

/**
 * Settings → AI. Read-only status plus one tiny fixed-prompt test. All fields
 * come from `/api/ai/status`; no third-party key or endpoint is shown.
 */
export function AiSettingsClient() {
  const [status, setStatus] = React.useState<StatusResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [testing, setTesting] = React.useState(false);
  const [test, setTest] = React.useState<TestResponse | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch("/api/ai/status", { cache: "no-store" });
      const data = (await res.json()) as StatusResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || `Status request failed (${res.status})`);
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load AI status.");
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function runTest() {
    setTesting(true);
    setError(null);
    try {
      const res = await apiFetch("/api/ai/test", { method: "POST" });
      const data = (await res.json()) as TestResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || `Test request failed (${res.status})`);
      setTest(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not test the model.");
    } finally {
      setTesting(false);
    }
  }

  const modeLabel = status?.mode === "deterministic" ? "Deterministic only" : "Self-hosted";
  const healthVariant: "success" | "warning" = status?.health.green ? "success" : "warning";

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI"
        description="Self-hosted model status and a deterministic-safe connectivity test. No hosted AI provider is contacted."
        breadcrumbs={[{ label: "Settings", href: "/settings/ai-training" }, { label: "AI" }]}
        primaryAction={
          <Button variant="secondary" onClick={() => void load()} disabled={testing}>
            Refresh
          </Button>
        }
      />

      {error && (
        <InlineAlert
          variant="error"
          title="Could not load AI status"
          description={error}
          onRetry={() => void load()}
        />
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <KpiTile label="Mode" value={modeLabel} caption="AI_MODE (self by default)" />
        <KpiTile label="Own model" value={status?.model ?? "—"} caption={status?.endpointHost ?? "No endpoint configured"} />
        <KpiTile
          label="Last latency"
          value={status?.lastLatencyMs ?? null}
          suffix={status?.lastLatencyMs === null ? "" : " ms"}
          caption="Health probe latency"
        />
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Connection</CardTitle>
              <CardDescription>{status?.statusLabel ?? "Loading status…"}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={healthVariant} dot>
                {status?.health.green ? "Online" : "Offline"}
              </Badge>
              <Badge variant="neutral">Adapter: {status?.adapterMode ?? "—"}</Badge>
              <Badge variant="outline">{status?.sourceBadge ?? "Deterministic"}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-caption text-text-muted">
            {status?.health.reason
              ? status.health.reason
              : status?.health.green
                ? "Own model answered its last health check."
                : "Deterministic mode is active; no model was called."}
          </p>
          <Button variant="primary" onClick={() => void runTest()} loading={testing}>
            Test model
          </Button>
          {test && (
            <div className="rounded border border-border bg-surface-2 p-3">
              <div className="flex items-center gap-2">
                <Badge variant={test.source === "own-model" ? "success" : "neutral"} dot>
                  {test.badge}
                </Badge>
                <span className="text-caption text-text-muted">{test.latencyMs} ms</span>
              </div>
              <p className="mt-2 break-words text-body">{test.text || "(no text returned)"}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
