"use client";

/** Operator-only adapter metrics panel (v2 WP6 follow-up, D-045). */

import * as React from "react";
import { InlineAlert, PageHeader } from "@/components/data/index";

interface TaskMetric {
  task: string;
  provider: string;
  gateCalls: number;
  gateFailures: number;
  failureRate: number;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
}

interface Summary {
  tasks: TaskMetric[];
  shadowAgreementRate: number | null;
  shadowSamples: number;
}

/** Whitelisted breaker metadata — no prompts, outputs or client ids. */
interface BreakerEntry {
  task: string;
  tripped: boolean;
  probing: boolean;
  cooldownMs: number;
  consecutiveFailures: number;
  lastFailureKind: string | null;
  calls: number;
  failureRate: number;
  p95LatencyMs: number | null;
}

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;
const ms = (value: number | null): string => (value === null ? "—" : `${Math.round(value)} ms`);

export function AdapterMetricsClient() {
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [breakers, setBreakers] = React.useState<BreakerEntry[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [unauthorized, setUnauthorized] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/ai-training/metrics", { cache: "no-store" });
        if (res.status === 401) {
          if (active) setUnauthorized(true);
          return;
        }
        const json = (await res.json()) as {
          summary?: Summary;
          breaker?: Record<string, BreakerEntry>;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error ?? "metrics unavailable");
        if (active) {
          setSummary(json.summary ?? null);
          setBreakers(Object.values(json.breaker ?? {}));
        }
      } catch (err) {
        if (active) setError(String(err));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (unauthorized) {
    return (
      <InlineAlert variant="warning" title="Operator access required" description="Sign in as an operator or supply the operator bearer token." />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Adapter metrics"
        description="Durable gate failures and latency by task and provider. Telemetry stores no prompts or outputs."
      />
      {error ? <InlineAlert variant="warning" title="Metrics unavailable" description={error} /> : null}
      <div className="rounded-lg border p-4">
        <h2 className="mb-2 text-sm font-semibold">Shadow agreement</h2>
        <p className="text-sm text-muted-foreground">
          {summary?.shadowAgreementRate === null || !summary
            ? "No shadow samples yet"
            : `${pct(summary.shadowAgreementRate)} across ${summary.shadowSamples} calls`}
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <h2 className="m-2 text-sm font-semibold">Adapter circuit breakers</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-2">Task</th>
              <th className="p-2">State</th>
              <th className="p-2">Calls in window</th>
              <th className="p-2">Failure rate</th>
              <th className="p-2">p95</th>
              <th className="p-2">Consecutive failures</th>
            </tr>
          </thead>
          <tbody>
            {breakers.map((row) => (
              <tr key={row.task} className="border-b last:border-0">
                <td className="p-2">{row.task}</td>
                <td className="p-2">
                  {row.probing ? "Probing" : row.tripped ? "Tripped" : "Closed"}
                  {row.tripped ? ` (${Math.round(row.cooldownMs / 1000)} s cooldown)` : ""}
                </td>
                <td className="p-2">{row.calls}</td>
                <td className="p-2">{pct(row.failureRate)}</td>
                <td className="p-2">{ms(row.p95LatencyMs)}</td>
                <td className="p-2">{row.consecutiveFailures}</td>
              </tr>
            ))}
            {!breakers.length ? (
              <tr><td className="p-2 text-muted-foreground" colSpan={6}>No breaker state recorded yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-2">Task</th>
              <th className="p-2">Provider</th>
              <th className="p-2">Gate calls</th>
              <th className="p-2">Failure rate</th>
              <th className="p-2">p50</th>
              <th className="p-2">p95</th>
            </tr>
          </thead>
          <tbody>
            {(summary?.tasks ?? []).map((row) => (
              <tr key={`${row.task}|${row.provider}`} className="border-b last:border-0">
                <td className="p-2">{row.task}</td>
                <td className="p-2">{row.provider}</td>
                <td className="p-2">{row.gateCalls}</td>
                <td className="p-2">{pct(row.failureRate)}</td>
                <td className="p-2">{ms(row.p50LatencyMs)}</td>
                <td className="p-2">{ms(row.p95LatencyMs)}</td>
              </tr>
            ))}
            {!summary?.tasks.length ? (
              <tr><td className="p-2 text-muted-foreground" colSpan={6}>No adapter telemetry yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
