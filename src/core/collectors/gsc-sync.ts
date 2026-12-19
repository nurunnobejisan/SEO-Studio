export interface GscQueryRow {
  query: string;
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscSyncResult {
  siteUrl: string;
  provenance: "measured" | "unavailable";
  rows: GscQueryRow[];
  error?: string;
  syncedAt: string;
}

export async function pullGscTopQueries(
  siteUrl: string,
  accessToken?: string
): Promise<GscSyncResult> {
  const syncedAt = new Date().toISOString();
  if (!accessToken) {
    return {
      siteUrl,
      provenance: "unavailable",
      rows: [],
      error: "GSC OAuth access token not connected.",
      syncedAt,
    };
  }

  try {
    const end = new Date();
    const start = new Date(end.getTime() - 28 * 86400_000);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);

    const apiUrl = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
      siteUrl
    )}/searchAnalytics/query`;

    const res = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        startDate: fmt(start),
        endDate: fmt(end),
        dimensions: ["query", "page"],
        rowLimit: 100,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        siteUrl,
        provenance: "unavailable",
        rows: [],
        error: `GSC HTTP ${res.status}`,
        syncedAt,
      };
    }

    const json = (await res.json()) as {
      rows?: Array<{
        keys?: string[];
        clicks?: number;
        impressions?: number;
        ctr?: number;
        position?: number;
      }>;
    };

    const rows: GscQueryRow[] = (json.rows ?? []).map((r) => ({
      query: r.keys?.[0] ?? "",
      page: r.keys?.[1] ?? "",
      clicks: r.clicks ?? 0,
      impressions: r.impressions ?? 0,
      ctr: Number(((r.ctr ?? 0) * 100).toFixed(2)),
      position: Number((r.position ?? 0).toFixed(1)),
    }));

    return { siteUrl, provenance: "measured", rows, syncedAt };
  } catch (err) {
    return {
      siteUrl,
      provenance: "unavailable",
      rows: [],
      error: err instanceof Error ? err.message : "GSC request failed",
      syncedAt,
    };
  }
}
