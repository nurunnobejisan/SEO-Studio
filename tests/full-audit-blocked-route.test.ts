import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import type { FullWebsiteAuditReport } from "@/core/full-audit/types.ts";

const report = {
  id: "audit-blocked",
  targetUrl: "https://www.example.com/",
  domain: "www.example.com",
  createdAt: new Date().toISOString(),
  durationMs: 50,
  overallScore: null,
  scores: { technical: null, onPage: null, headings: null, images: null, schema: null, gsc: null, aiVisibility: null },
  blocked: { statusCode: 403, reason: "The server returned HTTP 403.", server: "WAF" },
  aiGeoVisibility: null,
  actionPlan: [],
  dataProvenance: { measured: [], estimated: [], unavailable: [], simulated: false, notes: [] },
} as unknown as FullWebsiteAuditReport;

vi.mock("@/core/full-audit", () => ({
  runFullWebsiteAudit: vi.fn(async () => report),
}));

describe("POST /api/full-audit with a blocked target", () => {
  it("returns the blocked state and null scores rather than a fake grade", async () => {
    const { POST } = await import("@/app/api/full-audit/route");
    const req = new NextRequest("https://example.com/api/full-audit", {
      method: "POST",
      body: JSON.stringify({ targetUrl: report.targetUrl }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { blocked: { statusCode: number }; report: FullWebsiteAuditReport };
    expect(json.blocked.statusCode).toBe(403);
    expect(json.report.overallScore).toBeNull();
    expect(json.report.scores.technical).toBeNull();
    expect(json.report.aiGeoVisibility).toBeNull();
  });
});
