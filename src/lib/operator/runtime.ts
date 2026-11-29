/**
 * Production wiring for the signed operator tick (WS1 PR 1b).
 *
 * This is the ONLY system path that reads across tenants: the CRON_SECRET-signed
 * endpoint uses the service-role client here to enumerate due schedules and to
 * claim leases through `operator_acquire_lease`. Every downstream write still
 * carries the tenant_id and property_id read from the schedule row — never from
 * the request body. Request/user paths must keep using JWT-scoped clients + RLS.
 *
 * The healing pipeline is intentionally injected into `runOperatorTick`, so the
 * lease/scheduling work in this PR stays separate from PR 1c (durable adapter
 * wiring). The in-memory approval/rollback/event adapters here preserve the
 * human-approval default for this slice; PR 1c replaces them with the durable
 * `healing/supabase-adapters.ts` versions.
 *
 * A test seam (`setOperatorRuntimeForTests`) lets route tests inject a fully
 * in-memory runtime without touching Supabase or the network.
 */

import "server-only";
import { buildSnapshotFromHtml, runAudit } from "../../../rules/index.ts";
import type { AuditReport } from "../../../rules/types.ts";
import { createApprovalQueue } from "../../../healing/approval.ts";
import { createHealingEventBus } from "../../../healing/events.ts";
import {
  createSupabaseTickStore,
  type OperatorJobProcessor,
  type TickStore,
} from "../../../healing/operator-tick.ts";
import { createRollbackStore } from "../../../healing/rollback-store.ts";
import { createHealingRunner, NoConnectorError } from "../../../platform/worker.ts";
import { getPlatformRuntime } from "../platform/runtime.ts";
import { getSupabase, isSupabaseConfigured } from "../supabase.ts";

export interface OperatorTickRuntime {
  store: TickStore;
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
  // The real Supabase client satisfies the minimal structural query surface;
  // the cast is confined to this system-only wiring boundary.
  const store = createSupabaseTickStore(getSupabase() as unknown as Parameters<typeof createSupabaseTickStore>[0]);

  const processJob: OperatorJobProcessor = async (job) => {
    const { platform } = await getPlatformRuntime();
    const connector = platform.gateway.connectors.resolve(job.targetUrl);
    if (!connector) throw new NoConnectorError(job.targetUrl);

    const runner = createHealingRunner({
      resolveConnector: (targetUrl) => platform.gateway.connectors.resolve(targetUrl),
      resolveReport: resolveAuditReport,
      // PR 1c swaps these for the durable, tenant-scoped Supabase adapters.
      events: createHealingEventBus(),
      approvals: createApprovalQueue(),
      rollbackStore: createRollbackStore(),
      now: () => new Date().toISOString(),
    });
    return runner(job);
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
