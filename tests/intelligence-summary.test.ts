import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/intelligence/summary/route";

describe("/api/intelligence/summary", () => {
  it("answers the three core growth intelligence questions with honest provenance", async () => {
    const req = new Request("http://localhost/api/intelligence/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domain: "example.com",
        overallScore: 84,
        aiVisibility: 62,
        isHttps: true,
        llmsTxtFound: false,
        hasSchema: false,
        mode: "assisted",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      questions: {
        whereVisible: {
          seoHealthScore: { value: number | null; provenance: string };
          brandMentionRate: { value: number | null; provenance: string };
        };
        whyNotDiscovered: Array<{ id: string }>;
        whatToDoNext: Array<{ blockerId: string; requiresHumanApproval: boolean }>;
      };
    };

    expect(data.questions.whereVisible.seoHealthScore).toEqual({
      value: 84,
      provenance: "measured",
    });
    expect(data.questions.whereVisible.brandMentionRate).toEqual({
      value: null,
      provenance: "unavailable",
    });
    expect(data.questions.whyNotDiscovered.map((b) => b.id)).toEqual([
      "llms-txt-missing",
      "schema-missing",
    ]);
    expect(data.questions.whatToDoNext.every((a) => a.requiresHumanApproval)).toBe(true);
  });
});
