/** Connector-backed snapshot restore for manual, one-click rollback (PR 1d). */

import "server-only";
import { getPlatformRuntime } from "../platform/runtime.ts";

export type RestoreSnapshot = (targetUrl: string, snapshot: Record<string, unknown>) => Promise<void>;

let restoreOverride: RestoreSnapshot | null = null;

/** Test seam — no module-level tenant state, only an injected restore function. */
export function setRestoreForTests(restore: RestoreSnapshot | null): void {
  restoreOverride = restore;
}

export async function restoreSnapshot(
  targetUrl: string,
  snapshot: Record<string, unknown>,
): Promise<void> {
  if (restoreOverride) {
    await restoreOverride(targetUrl, snapshot);
    return;
  }
  const { platform } = await getPlatformRuntime();
  const connector = platform.gateway.connectors.resolve(targetUrl);
  if (!connector) {
    throw new Error(`no CMS connector registered for ${targetUrl}`);
  }
  await connector.restore(snapshot);
}
