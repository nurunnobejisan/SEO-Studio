import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { buildCitabilityScore } from "../rules/geo/citability";
import type { PageSnapshot } from "../rules/types";
import { GET, POST } from "../src/app/api/visibility/route";
import { saveVisibilityRun } from "../src/core/visibility/store";
import { buildGeoVisibilityScore, labelProviderMetrics } from "../src/core/visibility/score";
import type { VisibilitySummary } from "../src/core/visibility/types";

function snapshot(): PageSnapshot {
  return {
    url: "https://examplehotel.com/",
    hostname: "examplehotel.com",
    title: "Example Hotel",
    metaDescription: "Boutique hotel in Denver with a rooftop pool.",
    canonical: "https://examplehotel.com/",
    metaRobots: null,
    language: "en",
    headings: [
      { level: 1, text: "Example Hotel" },
      { level: 2, text: "What amenities does Example Hotel offer?" },
    ],
    images: [],
    links: [],
    wordCount: 620,
    textContent:
      "Example Hotel in Denver offers 42 rooms. Our rooftop pool is open daily. Ask about accessible rooms and parking.",
    jsonLd: [{ "@type": "Hotel", name: "Example Hotel", address: "Denver" }],
    scriptSrcs: [],
    openGraph: {},
    twitter: {},
    hasViewport: true,
    reservationWidgets: false,
  };
}

function summary(overrides: Partial<VisibilitySummary> = {}): VisibilitySummary {
  return {
    totalPrompts: 4,
    totalAnswersRequested: 4,
    availableAnswers: 2,
    unavailableAnswers: 2,
    mentionRate: 0.5,
    ownCitationCount: 1,
    byProvider: [
      {
        provider: "chatgpt",
        available: true,
        answeredPrompts: 2,
        mentionedPrompts: 1,
        mentionRate: 0.5,
        ownCitations: 1,
      },
      {
        provider: "ai_overviews",
        available: false,
        reason: "no official API",
        answeredPrompts: 0,
        mentionedPrompts: 0,
        mentionRate: null,
        ownCitations: null,
      },
    ],
    absentPromptIds: ["p2"],
    unmeasuredPromptIds: ["p3", "p4"],
    ...overrides,
  };
}

describe("buildGeoVisibilityScore", () => {
  it("returns null with an unavailable reason when no provider measured an answer", () => {
    const input = summary({ availableAnswers: 0, unavailableAnswers: 4, mentionRate: null, ownCitationCount: null });
    const original = structuredClone(input);
    const result = buildGeoVisibilityScore({ citability: buildCitabilityScore(snapshot()), summary: input });

    expect(result.score).toBeNull();
    expect(result.provenance).toBe("unavailable");
    expect(result.reason).toContain("not zero");
    expect(result.components.providerMentions.provenance).toBe("unavailable");
    expect(result.components.aiOverviews).toMatchObject({
      value: null,
      provenance: "unavailable",
      reason: expect.stringContaining("no official AI Overviews API"),
    });
    expect(input).toEqual(original);
  });

  it("blends estimated on-page citability with measured provider answers", () => {
    const citability = buildCitabilityScore(snapshot());
    const result = buildGeoVisibilityScore({ citability, summary: summary() });
    expect(result.provenance).toBe("estimated");
    expect(result.components.onPageCitability).toMatchObject({
      score: citability.score,
      provenance: "estimated",
    });
    expect(result.components.providerMentions).toMatchObject({
      score: 50,
      mentionRate: 0.5,
      provenance: "measured",
    });
    expect(result.score).toBe(Math.round(0.4 * citability.score + 0.6 * 50));
    expect(result.reason).toContain("estimated, not a measured citation count");
  });

  it("uses provider answers alone when no page snapshot is available", () => {
    const result = buildGeoVisibilityScore({
      citability: null,
      summary: summary({ mentionRate: 1, availableAnswers: 2, ownCitationCount: 2, absentPromptIds: [] }),
    });
    expect(result.score).toBe(100);
    expect(result.provenance).toBe("measured");
    expect(result.components.onPageCitability.provenance).toBe("unavailable");
  });

  it("labels provider metrics without changing measured vs null values", () => {
    const input = summary();
    const labelled = labelProviderMetrics(input.byProvider);
    expect(labelled.map((row) => row.provenance)).toEqual(["measured", "unavailable"]);
    expect(labelled[1]?.mentionRate).toBeNull();
    expect(labelled[0]?.mentionRate).toBe(0.5);
    expect(input.byProvider).toEqual(summary().byProvider);
  });
});

describe("visibility endpoints expose the additive score", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "seo-studio-vis-score-"));
    vi.stubEnv("SEO_STUDIO_DATA_DIR", dir);
    vi.stubEnv("PLATFORM_DEV_AUTH", "1");
    for (const key of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "PERPLEXITY_API_KEY", "GEMINI_API_KEY", "GOOGLE_AI_API_KEY"]) {
      vi.stubEnv(key, "");
    }
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  const authed = (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
    new NextRequest(url, {
      ...init,
      headers: {
        cookie: "cw_actor_id=test-actor; cw_actor_role=operator",
        ...(init?.headers as Record<string, string> | undefined),
      },
    });

  it("GET adds geoScore while keeping the existing response shape", async () => {
    const empty = await GET(authed("http://localhost/api/visibility?targetUrl=https://example.com"));
    expect(empty.status).toBe(200);
    const emptyBody = (await empty.json()) as { success: boolean; providers: unknown[]; runs: unknown[]; geoScore: unknown };
    expect(emptyBody.success).toBe(true);
    expect(Array.isArray(emptyBody.providers)).toBe(true);
    expect(Array.isArray(emptyBody.runs)).toBe(true);
    expect(emptyBody.geoScore).toBeNull();

    await saveVisibilityRun({
      id: "test-run",
      targetUrl: "https://example.com",
      brand: "Example",
      mode: "universal",
      startedAt: "2026-11-29T00:00:00.000Z",
      finishedAt: "2026-11-29T00:01:00.000Z",
      providersRequested: [],
      results: [],
      summary: summary({
        totalPrompts: 0,
        totalAnswersRequested: 0,
        availableAnswers: 0,
        unavailableAnswers: 0,
        mentionRate: null,
        ownCitationCount: null,
        byProvider: [],
        absentPromptIds: [],
        unmeasuredPromptIds: [],
      }),
    });
    const res = await GET(authed("http://localhost/api/visibility?targetUrl=https://example.com"));
    const body = (await res.json()) as {
      runs: unknown[];
      geoScore: { score: number | null; provenance: string };
    };
    expect(body.runs).toHaveLength(1);
    expect(body.geoScore).toMatchObject({ score: null, provenance: "unavailable" });
  });

  it("POST keeps run/gaps/patchPlans and adds approval-gated recommendations", async () => {
    const res = await POST(
      authed("http://localhost/api/visibility", {
        method: "POST",
        body: JSON.stringify({
          targetUrl: "https://examplehotel.com",
          brand: "Example Hotel",
          mode: "hotel",
          providers: ["ai_overviews"],
          maxPrompts: 2,
        }),
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      run: { summary: VisibilitySummary };
      gaps: { gaps: unknown[]; unmeasuredPrompts: unknown[] };
      patchPlans: unknown[];
      providers: unknown[];
      geoScore: { score: number | null; provenance: string };
      providerMetrics: Array<{ provider: string; provenance: string; mentionRate: number | null }>;
      recommendations: Array<{ status: string; autoApply: boolean }>;
    };
    expect(body.success).toBe(true);
    expect(Array.isArray(body.run.summary.byProvider)).toBe(true);
    expect(Array.isArray(body.gaps.gaps)).toBe(true);
    expect(Array.isArray(body.gaps.unmeasuredPrompts)).toBe(true);
    expect(Array.isArray(body.patchPlans)).toBe(true);
    expect(Array.isArray(body.providers)).toBe(true);
    expect(body.geoScore).toMatchObject({ score: null, provenance: "unavailable" });
    expect(body.providerMetrics.find((row) => row.provider === "ai_overviews")).toMatchObject({
      provenance: "unavailable",
      mentionRate: null,
    });
    expect(body.recommendations.every((row) => row.status === "pending_approval" && row.autoApply === false)).toBe(true);
  });
});
