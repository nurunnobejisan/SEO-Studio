import { describe, expect, it } from "vitest";
import { POST as alertsPost } from "@/app/api/fleet/alerts/route";
import { POST as patchPost } from "@/app/api/export/cms-patch/route";

describe("v1.0 Next SEO Ops APIs", () => {
  it("detects critical and warning regressions in /api/fleet/alerts", async () => {
    const req = new Request("http://localhost/api/fleet/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseline: {
          domain: "example.com",
          overallScore: 88,
          isNoindex: false,
          llmsTxtFound: true,
          jsonLdCount: 2,
        },
        current: {
          domain: "example.com",
          overallScore: 70,
          isNoindex: true,
          llmsTxtFound: false,
          jsonLdCount: 0,
        },
      }),
    });

    const res = await alertsPost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { alertCount: number; alerts: Array<{ id: string }> };
    expect(data.alertCount).toBe(4);
    expect(data.alerts.map((a) => a.id)).toContain("regression-noindex");
    expect(data.alerts.map((a) => a.id)).toContain("regression-schema-dropped");
  });

  it("generates deterministic CMS patches in /api/export/cms-patch", async () => {
    const req = new Request("http://localhost/api/export/cms-patch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domain: "example.com",
        cms: "wordpress",
        llmsTxtFound: false,
        hasSchema: false,
      }),
    });

    const res = await patchPost(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { patchCount: number; patches: Array<{ type: string }> };
    expect(data.patchCount).toBe(4);
    expect(data.patches.map((p) => p.type)).toContain("ai-readiness");
    expect(data.patches.map((p) => p.type)).toContain("json-ld");
  });
});
