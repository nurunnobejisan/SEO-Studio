/**
 * Production wiring for the signed operator tick (WS1 PR 1b).
 *
 * This is the ONLY system path that reads across tenants: the CRON_SECRET-signed
 * endpoint uses the service-role client here to enumerate due schedules and to
 * claim leases through `operator_acquire_lease`. Every downstream write still
 * carries the tenant_id and property_id read from the schedule row — never from
 * the request body. Request/user paths must keep using JWT-scoped clients + RLS.
 *
 * Each claimed job is scoped by the schedule row: the durable Supabase adapters
 * (`healing/supabase-adapters.ts`) are constructed from that scope, so approval,
 * rollback, events and failed-verify issues never cross tenants. The pipeline
 * calls are awaited, including the result sink, so the tick cannot mark a run
 * complete before its side effects are persisted.
 *
 * A test seam (`setOperatorRuntimeForTests`) lets route tests inject a fully
 * in-memory runtime without touching Supabase or the network.
 */

import "server-only";
import { buildSnapshotFromHtml, runAudit } from "../../../rules/index.ts";
import type { AuditReport } from "../../../rules/types.ts";
import {
  createSupabaseApprovalQueue,
  createSupabaseDeploymentRecorder,
  createSupabaseHealingEventBus,
  createSupabaseIssueSink,
  createSupabaseRollbackStore,
  failedVerificationIssueInput,
} from "../../../healing/supabase-adapters.ts";
import {
  createSupabaseTickStore,
  type OperatorJobProcessor,
  type TickSupabaseClient,
  type TickStore,
} from "../../../healing/operator-tick.ts";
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
  const client = getSupabase() as unknown as TickSupabaseClient;
  const store = createSupabaseTickStore(client);

  const processJob: OperatorJobProcessor = async (job, context) => {
    const scope = {
      client,
      tenantId: context.scope.tenantId,
      propertyId: context.scope.propertyId,
    };
    const [events, approvals, rollbackStore, issueSink, deployments] = await Promise.all([
      createSupabaseHealingEventBus(scope),
      createSupabaseApprovalQueue(scope),
      createSupabaseRollbackStore(scope),
      createSupabaseIssueSink(scope),
      createSupabaseDeploymentRecorder(scope),
    ]);

    const { platform } = await getPlatformRuntime();
    const connector = platform.gateway.connectors.resolve(job.targetUrl);
    if (!connector) throw new NoConnectorError(job.targetUrl);

    const runner = createHealingRunner({
      resolveConnector: (targetUrl) => platform.gateway.connectors.resolve(targetUrl),
      resolveReport: resolveAuditReport,
      events,
      approvals,
      rollbackStore,
      now: () => new Date().toISOString(),
      onResult: async (result) => {
        // One durable deployment row per run feeds the Operator UI's history and
        // one-call rollback. A failed verification is recorded as `failed` and
        // also opens/reopens an issue for the same property — never as success.
        await deployments.record(result);
        if (result.status === "rolled_back" && result.verification) {
          await issueSink.openFailedVerificationIssue(failedVerificationIssueInput(result));
        }
      },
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
