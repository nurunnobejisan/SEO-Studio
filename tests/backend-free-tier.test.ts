import { describe, expect, it } from "vitest";
import {
  cacheGetJson,
  cacheSetJson,
  checkDistributedRateLimit,
} from "../src/core/cache/upstash";
import { pullGscTopQueries } from "../src/core/collectors/gsc-sync";
import {
  formatSlackPayload,
  signWebhookPayload,
} from "../src/core/notifications/dispatcher";
import { recommendSemanticInternalLinks } from "../src/core/semantic/embeddings";
import { syncSnapshotToSupabase } from "../src/core/storage/sync-engine";

describe("Free-Tier Backend Architecture & Graceful Offline Fallbacks", () => {
  it("falls back to in-memory LRU cache and respects x-seo-studio-refresh: 1", async () => {
    await cacheSetJson("test:key", { ok: true, count: 42 }, 60);
    const hit = await cacheGetJson<{ ok: boolean; count: number }>("test:key");
    expect(hit.hit).toBe(true);
    expect(hit.data?.count).toBe(42);

    const bypass = await cacheGetJson("test:key", new Headers({ "x-seo-studio-refresh": "1" }));
    expect(bypass.hit).toBe(false);
    expect(bypass.backend).toBe("bypass");
  });

  it("enforces sliding-window rate limits in memory when Upstash is unconfigured", async () => {
    const r1 = await checkDistributedRateLimit("test-ip-1", 2, 60);
    const r2 = await checkDistributedRateLimit("test-ip-1", 2, 60);
    const r3 = await checkDistributedRateLimit("test-ip-1", 2, 60);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });

  it("respects zero_egress_only privacy flag in Supabase sync-engine", async () => {
    const res = await syncSnapshotToSupabase({
      propertyId: "prop-1",
      domain: "example.com",
      zeroEgressOnly: true,
      snapshotHash: "abc123",
      payload: {},
      updatedAt: new Date().toISOString(),
    });
    expect(res.synced).toBe(false);
    expect(res.mode).toBe("skipped-zero-egress");
  });

  it("returns provenance=unavailable when GSC OAuth token is absent", async () => {
    const res = await pullGscTopQueries("https://example.com/");
    expect(res.provenance).toBe("unavailable");
    expect(res.rows).toEqual([]);
  });

  it("computes semantic internal link recommendations via deterministic TF-IDF fallback", async () => {
    const recs = await recommendSemanticInternalLinks([
      {
        url: "https://example.com/rooms",
        title: "Luxury Waterfront Hotel Suites Boston",
        text: "Waterfront hotel suites with harbor views and marble bathrooms in Boston.",
      },
      {
        url: "https://example.com/dining",
        title: "Boston Harbor Waterfront Seafood Dining",
        text: "Waterfront seafood restaurant and harbor views in downtown Boston.",
      },
    ]);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs[0]?.similarityScore).toBeGreaterThan(0.2);
  });

  it("formats Slack regression alerts and signs webhook payloads with HMAC-SHA256", () => {
    const alert = formatSlackPayload({
      domain: "example.com",
      eventType: "noindex_detected",
      summary: "Meta robots changed to noindex on /",
      detectedAt: new Date().toISOString(),
    });
    expect(alert.text).toContain("example.com");
    const sig = signWebhookPayload(JSON.stringify(alert), "test-secret");
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
  });
});
