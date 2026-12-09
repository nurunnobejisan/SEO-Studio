import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonNoStore, normalizeError } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  siteUrl: z.string().trim().min(1).max(2048),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dimensions: z.array(z.enum(["date", "query", "page", "country", "device", "searchAppearance"])).max(5).optional(),
  rowLimit: z.number().int().min(1).max(25_000).optional(),
  startRow: z.number().int().min(0).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get("x-gsc-token")?.trim();
    if (!token) return jsonNoStore({ error: "Connect Google Search Console in Settings first." }, 401);
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) return jsonNoStore({ error: "Invalid Search Console request." }, 400);
    if (parsed.data.startDate > parsed.data.endDate) return jsonNoStore({ error: "Start date must be before end date." }, 400);

    const siteUrl = parsed.data.siteUrl.startsWith("sc-domain:")
      ? parsed.data.siteUrl
      : new URL(parsed.data.siteUrl).toString();
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        dimensions: parsed.data.dimensions ?? ["query"],
        rowLimit: parsed.data.rowLimit ?? 1000,
        startRow: parsed.data.startRow ?? 0,
        dataState: "all",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    const text = await response.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: "Google returned an unreadable response." }; }
    if (!response.ok) return jsonNoStore({ error: "Search Console request failed.", details: data }, response.status);
    const body = data as { rows?: Array<{ keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }> };
    return jsonNoStore({ rows: (body.rows ?? []).map((row) => ({
      keys: row.keys ?? [],
      clicks: Number(row.clicks ?? 0),
      impressions: Number(row.impressions ?? 0),
      ctr: Number(row.ctr ?? 0),
      position: Number(row.position ?? 0),
    })) });
  } catch (error) {
    return jsonNoStore({ error: normalizeError(error) }, 400);
  }
}
