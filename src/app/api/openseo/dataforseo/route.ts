import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonNoStore, normalizeError } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENDPOINTS = new Set([
  "appendix/user_data",
  "keywords_data/google_ads/search_volume/live",
  "dataforseo_labs/google/keyword_suggestions/live",
  "dataforseo_labs/google/bulk_keyword_difficulty/live",
  "dataforseo_labs/google/search_intent/live",
  "dataforseo_labs/google/ranked_keywords/live",
  "dataforseo_labs/google/relevant_pages/live",
  "dataforseo_labs/google/domain_rank_overview/live",
  "serp/google/organic/live/advanced",
  "backlinks/summary/live",
  "backlinks/referring_domains/live",
  "backlinks/backlinks/live",
  "backlinks/anchors/live",
  "on_page/task_post",
  "on_page/instant_pages",
  "business_data/google/my_business_info/live",
  "business_data/google/maps/live/advanced",
]);

const inputSchema = z.object({
  endpoint: z.string().min(1).max(160),
  payload: z.array(z.record(z.string(), z.unknown())).min(1).max(700),
});

function basicCredential(raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error("Add a DataForSEO key in Settings first.");
  if (value.includes(":")) return Buffer.from(value, "utf8").toString("base64");
  const decoded = Buffer.from(value, "base64").toString("utf8");
  if (decoded.includes(":")) return value;
  throw new Error("DataForSEO key must be login:password or its Base64 encoding.");
}

export async function POST(request: NextRequest) {
  try {
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) return jsonNoStore({ error: "Invalid DataForSEO request." }, 400);
    if (!ENDPOINTS.has(parsed.data.endpoint)) return jsonNoStore({ error: "DataForSEO endpoint is not allowed." }, 400);

    const authorization = `Basic ${basicCredential(request.headers.get("x-dataforseo-key") ?? "")}`;
    const response = await fetch(`https://api.dataforseo.com/v3/${parsed.data.endpoint}`, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(parsed.data.payload),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    const text = await response.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: "Provider returned an unreadable response." }; }
    return jsonNoStore({ data }, response.status);
  } catch (error) {
    return jsonNoStore({ error: normalizeError(error) }, 400);
  }
}

export async function GET(request: NextRequest) {
  try {
    const endpoint = request.nextUrl.searchParams.get("endpoint") ?? "";
    if (endpoint !== "appendix/user_data") return jsonNoStore({ error: "DataForSEO endpoint is not allowed." }, 400);
    const authorization = `Basic ${basicCredential(request.headers.get("x-dataforseo-key") ?? "")}`;
    const response = await fetch(`https://api.dataforseo.com/v3/${endpoint}`, {
      headers: { Authorization: authorization, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: "Provider returned an unreadable response." }; }
    return jsonNoStore({ data }, response.status);
  } catch (error) {
    return jsonNoStore({ error: normalizeError(error) }, 400);
  }
}
