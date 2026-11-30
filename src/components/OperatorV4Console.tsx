"use client";

/**
 * v4 Operator Loop console (WS1 PR 1d).
 *
 * Reads only the tenant/property-scoped v4 API. The property is chosen from the
 * properties the signed-in principal is a `client_members` member of; no tenant
 * id is accepted from the browser. Human approval remains the default: this UI
 * never mutates a client site, it records an approval decision or an audited,
 * snapshot-exact rollback.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Switch,
} from "@/components/ui";
import { SignInRequired, isOperatorAuthFailure } from "@/components/shell/SignInRequired";
import { apiErrorMessage, isAuthErrorCode } from "@/lib/api";

interface Property {
  id: string;
  name: string;
  url: string;
}

interface ScheduleView {
  id: string;
  targetUrl: string;
  cron: string;
  preset: string;
  enabled: boolean;
  autopilotPolicy: { enabled: boolean; maxRisk: "low" | "medium" | "high" };
  lastRunAt: string | null;
}

interface ProposalView {
  id: string;
  patchId: string;
  targetUrl: string;
  risk: string;
  status: string;
  note: string;
  createdAt: string;
}

interface IssueView {
  id: string;
  issueKey: string;
  category: string;
  risk: string;
  status: string;
  firstSeenAt: string;
}

interface EventView {
  id: string;
  runId: string | null;
  type: string;
  level: string;
  message: string;
  at: string;
}

interface DeploymentView {
  id: string;
  snapshotId: string | null;
  cmsTarget: string;
  status: string;
  applied: number;
  deployedAt: string | null;
  createdAt: string;
}

interface OperatorState {
  schedules: ScheduleView[];
  proposals: ProposalView[];
  issues: IssueView[];
  events: EventView[];
  deployments: DeploymentView[];
}

interface DigestView {
  subject: string;
  body: string;
  counts: { proposals: number; issues: number; failedDeployments: number };
  items: string[];
}

interface DigestPreferences {
  enabled: boolean;
  recipients: string[];
}

interface DigestCompose {
  webComposeUrl: string;
  mailtoUrl: string;
}

const EMPTY_STATE: OperatorState = {
  schedules: [],
  proposals: [],
  issues: [],
  events: [],
  deployments: [],
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(apiErrorMessage(body) || `Request failed (${response.status})`);
    throw Object.assign(error, {
      status: response.status,
      body,
      operatorAuth: isAuthErrorCode(response.status, body),
    });
  }
  return body as T;
}

function shortId(value: string): string {
  return value.slice(0, 8);
}

function statusVariant(status: string): "neutral" | "success" | "warning" | "error" {
  if (["approved", "deployed", "resolved", "rolled_back"].includes(status)) return "success";
  if (["pending", "open", "reopened", "queued"].includes(status)) return "warning";
  if (["rejected", "failed"].includes(status)) return "error";
  return "neutral";
}

export function OperatorV4Console() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [state, setState] = useState<OperatorState>(EMPTY_STATE);
  const [preferences, setPreferences] = useState<DigestPreferences>({
    enabled: false,
    recipients: [],
  });
  const [compose, setCompose] = useState<DigestCompose | null>(null);
  const [recipients, setRecipients] = useState("");
  const [draftCron, setDraftCron] = useState<Record<string, string>>({});
  const [draftEnabled, setDraftEnabled] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ properties: Property[] }>("/api/operator/properties")
      .then((body) => {
        if (!alive) return;
        setProperties(body.properties);
        const requested = new URLSearchParams(window.location.search).get("propertyId") ?? "";
        const selected = body.properties.some((item) => item.id === requested)
          ? requested
          : (body.properties[0]?.id ?? "");
        setPropertyId(selected);
        if (body.properties.length === 0) {
          setNotice("No property is linked to your organization yet. Ask an admin to add one.");
        }
      })
      .catch((reason: unknown) => {
        if (!alive) return;
        if (isOperatorAuthFailure(reason)) setAuthRequired(true);
        else setError(String(reason));
      });
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(async (id: string) => {
    if (!id) {
      setState(EMPTY_STATE);
      return;
    }
    setBusy(true);
    setError("");
    setAuthRequired(false);
    try {
      const [stateResponse, digestResponse] = await Promise.all([
        api<{ state: OperatorState }>(`/api/operator/state?propertyId=${encodeURIComponent(id)}`),
        api<{ preferences: DigestPreferences; compose: DigestCompose }>(
          `/api/operator/digest?propertyId=${encodeURIComponent(id)}`,
        ),
      ]);
      const next = stateResponse.state;
      setState(next);
      setPreferences(digestResponse.preferences);
      setCompose(digestResponse.compose);
      setRecipients(digestResponse.preferences.recipients.join(", "));
      const crons: Record<string, string> = {};
      const enabled: Record<string, boolean> = {};
      for (const schedule of next.schedules) {
        crons[schedule.id] = schedule.cron;
        enabled[schedule.id] = schedule.enabled;
      }
      setDraftCron(crons);
      setDraftEnabled(enabled);
    } catch (reason) {
      if (isOperatorAuthFailure(reason)) setAuthRequired(true);
      else setError(String(reason));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load(propertyId);
  }, [propertyId, load]);

  async function run(label: string, action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError("");
    setAuthRequired(false);
    setNotice("");
    try {
      await action();
      setNotice(`${label} complete.`);
      await load(propertyId);
    } catch (reason) {
      if (isOperatorAuthFailure(reason)) setAuthRequired(true);
      else setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  function saveSchedule(schedule: ScheduleView): Promise<void> {
    return api("/api/operator/schedules", {
      method: "POST",
      body: JSON.stringify({
        propertyId,
        scheduleId: schedule.id,
        targetUrl: schedule.targetUrl,
        cron: draftCron[schedule.id] ?? schedule.cron,
        preset: schedule.preset,
        enabled: draftEnabled[schedule.id] ?? schedule.enabled,
        autopilotPolicy: schedule.autopilotPolicy,
      }),
    }).then(() => undefined);
  }

  function rollbackDeployment(deployment: DeploymentView): Promise<void> {
    if (!deployment.snapshotId || deployment.status === "rolled_back") return Promise.resolve();
    if (!window.confirm(`Restore the exact stored snapshot for deployment ${shortId(deployment.id)}?`)) {
      return Promise.resolve();
    }
    return api(`/api/operator/deployments/${encodeURIComponent(deployment.id)}/rollback`, {
      method: "POST",
      body: JSON.stringify({ propertyId }),
    }).then(() => undefined);
  }

  function decide(proposalId: string, decision: "approved" | "rejected"): Promise<void> {
    return api(`/api/operator/approvals/${encodeURIComponent(proposalId)}/decide`, {
      method: "POST",
      body: JSON.stringify({ propertyId, decision }),
    }).then(() => undefined);
  }

  function saveDigest(): Promise<void> {
    return api("/api/operator/digest", {
      method: "POST",
      body: JSON.stringify({
        propertyId,
        enabled: preferences.enabled,
        recipients: recipients.split(/[,;]/),
      }),
    }).then(() => undefined);
  }

  const selected = properties.find((item) => item.id === propertyId);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-title text-text">Operator Loop</h1>
          <p className="mt-1 max-w-2xl text-body text-text-muted">
            Tenant-scoped watch → detect → approve → deploy → verify → learn state.
            Human approval is the default; autopilot stays off unless explicitly
            enabled on a schedule.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="operator-property" className="text-caption text-text-muted">
            Property
          </label>
          <select
            id="operator-property"
            className="h-9 rounded-sm border border-border bg-surface px-2 text-body text-text"
            value={propertyId}
            onChange={(event) => setPropertyId(event.target.value)}
            disabled={busy}
          >
            <option value="">Select a property…</option>
            {properties.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name || item.url || shortId(item.id)}
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" onClick={() => void load(propertyId)} disabled={busy || !propertyId}>
            {busy ? "Loading…" : "Refresh"}
          </Button>
        </div>
      </header>

      {authRequired ? (
        <SignInRequired
          nextPath="/operator"
          description="Sign in as an operator to use the Operator Loop."
          onRetry={() => void load(propertyId)}
        />
      ) : error ? (
        <div role="alert" className="surface-card border-error/30 bg-error-soft p-3 text-body text-error-fg">
          {error}. If you are not signed in, use the{" "}
          <Link className="underline" href="/platform">
            Operator Console
          </Link>{" "}
          sign-in first.
        </div>
      ) : null}
      {notice ? (
        <div role="status" className="surface-card border-border bg-surface-2 p-3 text-body text-text-muted">
          {notice}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Schedules</CardTitle>
          {selected ? <Badge variant="neutral">{selected.url || shortId(selected.id)}</Badge> : null}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-body">
            <thead>
              <tr className="border-b border-border text-left text-caption text-text-muted">
                <th className="py-2">Target</th>
                <th className="py-2">Cron</th>
                <th className="py-2">Preset</th>
                <th className="py-2">Enabled</th>
                <th className="py-2">Autopilot</th>
                <th className="py-2">Last run</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {state.schedules.map((schedule) => (
                <tr key={schedule.id} className="border-b border-border/60 align-middle">
                  <td className="py-2">{schedule.targetUrl}</td>
                  <td className="py-2">
                    <Input
                      aria-label={`Cron for ${schedule.targetUrl}`}
                      className="h-8 w-32"
                      value={draftCron[schedule.id] ?? schedule.cron}
                      onChange={(event) =>
                        setDraftCron((current) => ({ ...current, [schedule.id]: event.target.value }))
                      }
                    />
                  </td>
                  <td className="py-2">{schedule.preset}</td>
                  <td className="py-2">
                    <Switch
                      aria-label={`Enable schedule ${shortId(schedule.id)}`}
                      checked={draftEnabled[schedule.id] ?? schedule.enabled}
                      onCheckedChange={(checked) =>
                        setDraftEnabled((current) => ({ ...current, [schedule.id]: checked }))
                      }
                    />
                  </td>
                  <td className="py-2">
                    <Badge variant={schedule.autopilotPolicy.enabled ? "warning" : "success"}>
                      {schedule.autopilotPolicy.enabled
                        ? `on (${schedule.autopilotPolicy.maxRisk})`
                        : "off"}
                    </Badge>
                  </td>
                  <td className="py-2 text-text-muted">{schedule.lastRunAt ?? "never"}</td>
                  <td className="py-2 text-right">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run("Schedule saved", () => saveSchedule(schedule))}>
                      Save
                    </Button>
                  </td>
                </tr>
              ))}
              {state.schedules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-text-muted">
                    No schedules for this property yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Proposals awaiting review</CardTitle>
          <Badge variant="notice">{state.proposals.filter((item) => item.status === "pending").length} pending</Badge>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-body">
            <thead>
              <tr className="border-b border-border text-left text-caption text-text-muted">
                <th className="py-2">ID</th>
                <th className="py-2">Target</th>
                <th className="py-2">Risk</th>
                <th className="py-2">Status</th>
                <th className="py-2">Created</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {state.proposals.map((proposal) => (
                <tr key={proposal.id} className="border-b border-border/60">
                  <td className="py-2 font-mono">{shortId(proposal.id)}</td>
                  <td className="py-2">{proposal.targetUrl}</td>
                  <td className="py-2">{proposal.risk}</td>
                  <td className="py-2">
                    <Badge variant={statusVariant(proposal.status)}>{proposal.status}</Badge>
                  </td>
                  <td className="py-2 text-text-muted">{proposal.createdAt}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" disabled={busy || proposal.status !== "pending"} onClick={() => void run("Proposal approved", () => decide(proposal.id, "approved"))}>
                        Approve
                      </Button>
                      <Button size="sm" variant="destructive" disabled={busy || proposal.status !== "pending"} onClick={() => void run("Proposal rejected", () => decide(proposal.id, "rejected"))}>
                        Reject
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {state.proposals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-text-muted">
                    No proposals recorded for this property.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Healing issues</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-body">
              <thead>
                <tr className="border-b border-border text-left text-caption text-text-muted">
                  <th className="py-2">Key</th>
                  <th className="py-2">Category</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">First seen</th>
                </tr>
              </thead>
              <tbody>
                {state.issues.map((issue) => (
                  <tr key={issue.id} className="border-b border-border/60">
                    <td className="py-2 font-mono">{issue.issueKey}</td>
                    <td className="py-2">{issue.category}</td>
                    <td className="py-2">
                      <Badge variant={statusVariant(issue.status)}>{issue.status}</Badge>
                    </td>
                    <td className="py-2 text-text-muted">{issue.firstSeenAt}</td>
                  </tr>
                ))}
                {state.issues.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-text-muted">
                      No open issues.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Deployments</CardTitle>
            <Badge variant="neutral">one-call rollback</Badge>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-body">
              <thead>
                <tr className="border-b border-border text-left text-caption text-text-muted">
                  <th className="py-2">ID</th>
                  <th className="py-2">Target</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Snapshot</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {state.deployments.map((deployment) => (
                  <tr key={deployment.id} className="border-b border-border/60">
                    <td className="py-2 font-mono">{shortId(deployment.id)}</td>
                    <td className="py-2">{deployment.cmsTarget}</td>
                    <td className="py-2">
                      <Badge variant={statusVariant(deployment.status)}>{deployment.status}</Badge>
                    </td>
                    <td className="py-2 font-mono">{deployment.snapshotId ? shortId(deployment.snapshotId) : "—"}</td>
                    <td className="py-2 text-right">
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy || !deployment.snapshotId || deployment.status === "rolled_back"}
                        onClick={() => void run("Rollback complete", () => rollbackDeployment(deployment))}
                      >
                        {deployment.status === "rolled_back" ? "Rolled back" : "Roll back"}
                      </Button>
                    </td>
                  </tr>
                ))}
                {state.deployments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-text-muted">
                      No deployments recorded for this property.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Operator events</CardTitle>
          <Badge variant="neutral">latest {state.events.length}</Badge>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-body">
            {state.events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-2">
                <Badge variant={event.level === "error" ? "error" : "neutral"}>{event.type}</Badge>
                <span className="text-text">{event.message}</span>
                <span className="ml-auto text-caption text-text-muted">{event.at}</span>
              </li>
            ))}
            {state.events.length === 0 ? (
              <li className="py-2 text-text-muted">No events recorded yet.</li>
            ) : null}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Approval digest</CardTitle>
          <Badge variant={preferences.enabled ? "notice" : "neutral"}>
            {preferences.enabled ? "configured" : "off"}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <Switch
            label="Enable digest preview"
            checked={preferences.enabled}
            onCheckedChange={(checked) => setPreferences((current) => ({ ...current, enabled: checked }))}
          />
          <div className="space-y-1">
            <label htmlFor="operator-digest-recipients" className="text-caption text-text-muted">
              Recipients (comma separated)
            </label>
            <Input
              id="operator-digest-recipients"
              className="max-w-xl"
              value={recipients}
              placeholder="ops@example.com, owner@example.com"
              onChange={(event) => setRecipients(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || !propertyId} onClick={() => void run("Digest preferences saved", saveDigest)}>
              Save preferences
            </Button>
            <Button size="sm" variant="secondary" disabled={busy || !propertyId} onClick={() => void load(propertyId)}>
              Refresh preview
            </Button>
            {compose ? (
              <>
                <a className="text-body text-link underline" href={compose.webComposeUrl} target="_blank" rel="noreferrer">
                  Open in Gmail
                </a>
                <a className="text-body text-link underline" href={compose.mailtoUrl}>
                  Open mail client
                </a>
              </>
            ) : null}
          </div>
          <p className="text-caption text-text-muted">
            Nothing is sent automatically. The digest is built only from this property&apos;s state;
            open the compose link to send it yourself.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
