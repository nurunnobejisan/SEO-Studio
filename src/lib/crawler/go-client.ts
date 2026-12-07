import { z } from "zod";
import { PageSnapshotSchema } from "../../../rules/schema";

const ProvenanceSchema = z.enum(["measured", "estimated", "unavailable"]);

const GoCrawlResponseSchema = z.object({
  snapshots: z.array(PageSnapshotSchema),
  provenance: z.record(ProvenanceSchema).optional(),
  warnings: z.array(z.string()).optional(),
  truncated: z.boolean().optional(),
});

export type GoCrawlProvenance = z.infer<typeof ProvenanceSchema>;
export type GoCrawlSnapshot = z.infer<typeof PageSnapshotSchema>;

export interface GoCrawlerOptions {
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

export async function fetchGoSnapshot(
  url: string,
  options: GoCrawlerOptions = {},
): Promise<{ snapshot: GoCrawlSnapshot; provenance: Record<string, GoCrawlProvenance> } | null> {
  const baseUrl = (options.baseUrl ?? process.env.CRAWLER_GO_URL ?? "").trim().replace(/\/+$/, "");
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
  const token = options.token ?? process.env.CRAWLER_GO_TOKEN;

  try {
    const response = await (options.fetcher ?? fetch)(`${baseUrl}/crawl`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ url, maxPages: 1, maxDepth: 0 }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Go crawler returned HTTP ${response.status}`);
    }

    const payload: unknown = await response.json();
    const parsed = GoCrawlResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new Error(`Go crawler response failed PageSnapshot validation: ${parsed.error.message}`);
    }
    const snapshot = parsed.data.snapshots.find((candidate) => {
      try {
        const snapshotURL = new URL(candidate.url);
        const requestedURL = new URL(url);
        return (
          (snapshotURL.protocol === "http:" || snapshotURL.protocol === "https:") &&
          snapshotURL.hostname.toLowerCase() === requestedURL.hostname.toLowerCase()
        );
      } catch {
        return false;
      }
    });
    if (!snapshot) {
      throw new Error("Go crawler returned no snapshot for the requested URL");
    }

    console.info("[crawler] Go sidecar handled page", { url, provenance: parsed.data.provenance ?? {} });
    return { snapshot, provenance: parsed.data.provenance ?? {} };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn("[crawler] Go sidecar unavailable; falling back to TypeScript crawler", { url, reason });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
