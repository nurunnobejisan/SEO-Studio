/**
 * Production wiring for the signed operator tick.
 *
 * This is the ONLY system path that reads across tenants: the CRON_SECRET-signed
 * endpoint uses the service-role client here to enumerate due schedules and to
 * claim leases. Every downstream write still carries explicit tenant_id and
 * property_id from the DB row (never from the request body). Request/user paths
 * must keep using `createTenantScopedClient` + RLS instead.
 *
 * A test seam (`setOperatorRuntimeForTests`) lets route tests inject a fully
 * in-memory runtime without touching Supabase or the network.
 */

import "server-only";
import { buildSnapshotFromHtml, runAudit } from "../../../rules/index.ts";
import type { AuditReport } from "../../../rules/types.ts";
import { createHealingRunner, NoConnectorError } from "../../../platform/worker.ts";
import { getPlatformRuntime } from "../platform/runtime.ts";
import { getSupabase, isSupabaseConfigured } from "../supabase.ts";
import { createSupabaseOperatorStores } from "./adapters.ts";
import { createSupabaseOperatorStore, type OperatorStore } from "./store.ts";
import type { OperatorJobProcessor } from "./tick.ts";

export interface OperatorTickRuntime {
  store: OperatorStore;
  processJob: OperatorJobProcessor;
}

/** Fetch and audit one target for the healing pipeline. */
export async function resolveAuditReport(targetUrl: string): Promise<AuditReport> {
  let url: URL;
  try {
    url = new URL(targetUrl);
  } catch {
    throw new Error(`invalid schedule target URL: ${targetUrl}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`unsupported schedule target protocol: ${url.protocol}`);
  }
  const response = await fetch(targetUrl, {
    headers: { "user-agent": "SeoStudioOperator/4.0 (+https://seo-studio-one.vercel.app)" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`failed to fetch ${targetUrl} (HTTP ${response.status})`);
  }
  const html = await response.text();
  return runAudit(buildSnapshotFromHtml(html, targetUrl), { now: new Date().toISOString() });
}

function productionRuntime(): OperatorTickRuntime {
  if (!isSupabaseConfigured()) {
    throw new Error(
      "operator tick requires Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY); " +
        "set these or inject a test runtime",
    );
  }
  const store = createSupabaseOperatorStore(getSupabase());
  const processJob: OperatorJobProcessor = async (job, context) => {
    const { platform } = await getPlatformRuntime();
    const resolveConnector = (targetUrl: string) => platform.gateway.connectors.resolve(targetUrl);
    if (!resolveConnector(job.targetUrl)) {
      throw new NoConnectorError(job.targetUrl);
    }
    const adapters = createSupabaseOperatorStores(store, context.scope);
    await adapters.hydrate();
    const runner = createHealingRunner({
      resolveConnector,
      resolveReport: resolveAuditReport,
      policy: context.schedule.autopilotPolicy,
      events: adapters.events,
      approvals: adapters.approvals,
      rollbackStore: adapters.rollbackStore,
      now: () => new Date().toISOString(),
    });
    const result = await runner(job);
    // Flush approvals/snapshots/events before the run is marked terminal.
    await adapters.flush();
    return result;
  };
  return { store, processJob };
}

let runtimeOverride: OperatorTickRuntime | null = null;

/** Resolve the tick runtime, building the production one lazily. */
export function getOperatorTickRuntime(): OperatorTickRuntime {
  return runtimeOverride ?? productionRuntime();
}

/** Test seam: replace the runtime for the lifetime of a test. */
export function setOperatorRuntimeForTests(runtime: OperatorTickRuntime | null): void {
  runtimeOverride = runtime;
}
