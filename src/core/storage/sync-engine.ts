export interface SyncEnvelope {
  propertyId: string;
  domain: string;
  zeroEgressOnly: boolean;
  snapshotHash: string;
  payload: Record<string, unknown>;
  updatedAt: string;
}

export interface SyncResult {
  synced: boolean;
  mode: "local-only" | "supabase-synced" | "skipped-zero-egress";
  reason?: string;
}

export async function syncSnapshotToSupabase(
  envelope: SyncEnvelope
): Promise<SyncResult> {
  if (envelope.zeroEgressOnly) {
    return {
      synced: false,
      mode: "skipped-zero-egress",
      reason: "Property has zero_egress_only enabled; cloud sync bypassed.",
    };
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return {
      synced: false,
      mode: "local-only",
      reason: "Supabase env vars not configured; data remains persisted locally.",
    };
  }

  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/audit_snapshots`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        property_id: envelope.propertyId,
        domain: envelope.domain,
        snapshot_hash: envelope.snapshotHash,
        payload: envelope.payload,
        updated_at: envelope.updatedAt,
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      return {
        synced: false,
        mode: "local-only",
        reason: `Supabase returned HTTP ${res.status}`,
      };
    }

    return { synced: true, mode: "supabase-synced" };
  } catch (err) {
    return {
      synced: false,
      mode: "local-only",
      reason: err instanceof Error ? err.message : "Network error",
    };
  }
}
