import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runFullWebsiteAudit } from "@/core/full-audit/audit-runner.ts";
import { buildIssuesByDimension, buildMeasuredVitals, summarizeSeverityCounts } from "@/lib/audit-view-model.ts";
import { auditReportSchema } from "@/core/reporting/schema.ts";
import { buildAuditCsvReport } from "@/core/reporting/csv-report.ts";
import { buildAuditHtmlReport } from "@/core/reporting/html-report.ts";
import { parseFullAuditPayload } from "../chrome-extension/src/engine/full-audit-client.ts";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock("@/lib/security/egress.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/egress.ts")>();
  return {
    ...actual,
    assertEgressAllowed: vi.fn(async (url: string) => url),
    readTextCapped: vi.fn(async () => ""),
    safeFetch: fetchMock,
  };
});

const TARGET = "https://www.example.com/";

function respond(status: number, server = "WAF") {
  return {
    response: new Response("", { status, headers: { server } }),
    requestedUrl: TARGET,
    finalUrl: TARGET,
    redirects: [],
  };
}

beforeAll(() => {
  // Force the live path: Vitest normally makes the runner skip its fetch.
  vi.stubEnv("VITEST", undefined);
  vi.stubEnv("CI", undefined);
  vi.stubEnv("NODE_TEST_CONTEXT", undefined);
  vi.stubEnv("NODE_ENV", "development");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("blocked full audit", () => {
  it("returns null scores and an explicit reason for HTTP 403", async () => {
    fetchMock.mockImplementation(async (url: string) => respond(url === TARGET ? 403 : 404));
    const report = await runFullWebsiteAudit({ targetUrl: TARGET, includeGsc: false, includeGeo: false });

    expect(report.blocked).toEqual({
      statusCode: 403,
      server: "WAF",
      reason: expect.stringContaining("blocked our crawler"),
    });
    expect(report.overallScore).toBeNull();
    expect(Object.values(report.scores)).toEqual([null, null, null, null, null, null, null]);
    expect(report.aiGeoVisibility).toBeNull();
    expect(report.geoAudit).toBeNull();
    expect(report.issues).toEqual([]);
    expect(report.actionPlan).toEqual([]);
    expect(report.dataProvenance.measured).toEqual([]);
    expect(JSON.stringify(report)).not.toMatch(/"overallScore":0|"technical":0/);
  });

  it.each([
    [429, "blocked our crawler"],
    [500, "returned HTTP 500"],
  ])("returns no numeric score for HTTP %i", async (status, reason) => {
    fetchMock.mockImplementation(async (url: string) => respond(url === TARGET ? status : 404));
    const report = await runFullWebsiteAudit({ targetUrl: TARGET, includeGsc: false, includeGeo: false });

    expect(report.blocked?.statusCode).toBe(status);
    expect(report.blocked?.reason).toContain(reason);
    expect(report.overallScore).toBeNull();
    for (const score of Object.values(report.scores)) expect(score).toBeNull();
    expect(report.aiGeoVisibility).toBeNull();
  });

  it("reports a failed fetch as blocked (no response) instead of a scored page", async () => {
    fetchMock.mockRejectedValue(new Error("connection refused"));
    const report = await runFullWebsiteAudit({ targetUrl: TARGET, includeGsc: false, includeGeo: false });

    expect(report.blocked?.statusCode).toBe(0);
    expect(report.blocked?.reason).toBe("The site could not be reached (DNS, timeout or TLS error).");
    expect(report.overallScore).toBeNull();
    expect(report.scores.technical).toBeNull();
  });

  it("does not fabricate issues, vitals or exports from an empty blocked page", async () => {
    fetchMock.mockImplementation(async (url: string) => respond(url === TARGET ? 403 : 404));
    const report = await runFullWebsiteAudit({ targetUrl: TARGET, includeGsc: false, includeGeo: false });

    const issues = Object.values(buildIssuesByDimension(report)).flat();
    expect(issues).toHaveLength(1);
    expect(issues[0].id).toBe("audit-blocked");
    expect(issues[0].title).toContain("403");
    expect(buildMeasuredVitals(report)).toBeUndefined();
    expect(summarizeSeverityCounts(report).pagesCrawled).toBe(0);

    expect(auditReportSchema.safeParse(report).success).toBe(true);
    const csv = buildAuditCsvReport(report);
    expect(csv).toContain("not available");
    expect(csv).toContain("Blocked");
    const html = buildAuditHtmlReport(report);
    expect(html).toContain("Audit blocked");
    expect(html).toContain("Not measured");

    expect(parseFullAuditPayload({ success: true, report })).toEqual({
      ok: false,
      reason: expect.stringContaining("blocked our crawler"),
    });
  });

  it("still scores a page that returned 200", async () => {
    fetchMock.mockImplementation(async (url: string) => respond(url === TARGET ? 200 : 404));
    const report = await runFullWebsiteAudit({ targetUrl: TARGET, includeGsc: false, includeGeo: false });

    expect(report.blocked).toBeUndefined();
    expect(report.overallScore).toBeGreaterThan(0);
  });
});
