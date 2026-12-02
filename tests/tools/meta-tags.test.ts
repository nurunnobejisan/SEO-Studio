import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  analyzeMetaTags,
  generateMetaHeadHtml,
  truncateToPixelWidth,
  type MetaTagInput,
} from "@/core/tools/meta-tags";
import {
  calculatePixelWidth,
  META_DESC_PIXEL_LIMIT,
  TITLE_PIXEL_LIMIT,
} from "@/engine/pixelCalculator";
import { resetRateLimits } from "@/lib/security/rate-limit";

const BASE_INPUT: MetaTagInput = {
  title: "The Nines Portland | Luxury Hotel in Portland",
  description:
    "Stay at The Nines in downtown Portland, OR. Explore suites and dining steps from Pioneer Square.",
  canonicalUrl: "https://www.thenines.com/",
  robotsIndex: "index",
  robotsFollow: "follow",
  ogTitle: "",
  ogDescription: "",
  ogImage: "https://www.thenines.com/images/lobby.jpg",
  ogType: "hotel",
  twitterCard: "summary_large_image",
  hreflangRows: [{ lang: "en-US", url: "https://www.thenines.com/" }],
};

describe("B1 — Meta Tag Generator core logic", () => {
  it("computes pixel widths via pixelCalculator and passes clean metadata", () => {
    const res = analyzeMetaTags(BASE_INPUT, {
      brandName: "The Luxury Collection",
      propertyName: "The Nines Portland",
    });

    expect(res.titlePixel.pixelWidth).toBe(calculatePixelWidth(BASE_INPUT.title));
    expect(res.descPixel.pixelWidth).toBe(calculatePixelWidth(BASE_INPUT.description));
    expect(res.titlePixel.isOver).toBe(false);
    expect(res.descPixel.isOver).toBe(false);
    expect(res.checks.find((c) => c.id === "brand-in-title")?.status).toBe("pass");
    expect(res.checks.find((c) => c.id === "canonical")?.status).toBe("pass");
    expect(res.checks.find((c) => c.id === "og-image")?.status).toBe("pass");
  });

  it("ignores 'Independent' brand label and checks property name instead", () => {
    const res = analyzeMetaTags(
      { ...BASE_INPUT, title: "Hotel Fauchere | Historic Boutique Hotel in Milford, PA" },
      { brandName: "Independent", propertyName: "Hotel Fauchere" }
    );
    expect(res.checks.find((c) => c.id === "brand-in-title")?.status).toBe("pass");
  });

  it("flags duplicate words, ALL-CAPS, missing/relative canonical, non-absolute og:image, and noindex", () => {
    const res = analyzeMetaTags(
      {
        ...BASE_INPUT,
        title: "PORTLAND HOTEL PORTLAND LUXURY SUITES",
        description: "BOOK NOW SAVE TODAY.",
        canonicalUrl: "/hotels/portland",
        ogImage: "/hero.jpg",
        robotsIndex: "noindex",
      },
      { brandName: "Marriott", propertyName: "AC Hotel Portland" }
    );

    expect(res.checks.find((c) => c.id === "brand-in-title")?.status).toBe("warn");
    expect(res.checks.find((c) => c.id === "duplicate-words")?.status).toBe("warn");
    expect(res.checks.find((c) => c.id === "all-caps")?.status).toBe("warn");
    expect(res.checks.find((c) => c.id === "canonical")?.status).toBe("fail");
    expect(res.checks.find((c) => c.id === "og-image")?.status).toBe("fail");
    expect(res.checks.find((c) => c.id === "robots-noindex")?.status).toBe("warn");
  });

  it("truncates desktop SERP preview at 580px / 920px with ellipsis", () => {
    const longTitle = "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW";
    const truncTitle = truncateToPixelWidth(longTitle, TITLE_PIXEL_LIMIT);
    expect(truncTitle.truncated).toBe(true);
    expect(truncTitle.text.endsWith("…")).toBe(true);
    expect(truncTitle.pixelWidth).toBeLessThanOrEqual(TITLE_PIXEL_LIMIT);

    const longDesc = "Hotel accommodations and rooftop dining in downtown Portland ".repeat(6);
    const truncDesc = truncateToPixelWidth(longDesc, META_DESC_PIXEL_LIMIT);
    expect(truncDesc.truncated).toBe(true);
    expect(truncDesc.text.endsWith("…")).toBe(true);
    expect(truncDesc.pixelWidth).toBeLessThanOrEqual(META_DESC_PIXEL_LIMIT);
  });

  it("escapes HTML text, attributes, and rejects javascript: URLs in <head> output", () => {
    const html = generateMetaHeadHtml({
      ...BASE_INPUT,
      title: `Hotel </title><script>alert(1)</script>`,
      description: `Stay "safe" & <happy>`,
      canonicalUrl: `javascript:alert(1)`,
      ogImage: `https://example.com/a.jpg" onload="alert(1)`,
      hreflangRows: [{ lang: `en" onmouseover="x()`, url: `javascript:alert(2)` }],
    });

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&quot;safe&quot; &amp; &lt;happy&gt;");
    expect(html).toContain("&quot; onload=&quot;");
    expect(html).not.toContain(`href="javascript:`);
  });
});

describe("Part C — POST /api/tools/meta-suggest", () => {
  const ENV_SNAPSHOT = { ...process.env };

  beforeEach(() => {
    resetRateLimits();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in ENV_SNAPSHOT)) delete process.env[key];
    }
    Object.assign(process.env, ENV_SNAPSHOT);
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("allows unauthenticated requests even when operator token is missing in production", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SEO_STUDIO_API_BEARER_TOKEN;

    const { POST } = await import("@/app/api/tools/meta-suggest/route");
    const res = await POST(
      new Request("http://localhost:3000/api/tools/meta-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "The Nines Portland" }),
      })
    );
    expect(res.status).not.toBe(401);
  });

  it("returns 3 server-scored suggestions and enforces per-IP rate limit", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.SEO_STUDIO_API_BEARER_TOKEN = "test-meta-suggest-operator-token-32b";
    process.env.GROQ_API_KEY = "test-groq-key";

    vi.doMock("@/core/claude", async () => {
      const actual = await vi.importActual<typeof import("@/core/claude")>("@/core/claude");
      return {
        ...actual,
        isClaudeConfigured: () => true,
        generateClaudeText: async () =>
          JSON.stringify({
            suggestions: [
              "Book direct at The Nines in downtown Portland, OR near Pioneer Courthouse Square.",
              "Discover spacious guest rooms and rooftop dining at The Nines Hotel in Portland.",
              "Experience boutique hospitality in downtown Portland at The Nines Hotel today.",
            ],
          }),
      };
    });

    const { POST } = await import("@/app/api/tools/meta-suggest/route");
    const makeReq = () =>
      new Request("http://localhost:3000/api/tools/meta-suggest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          authorization: "Bearer test-meta-suggest-operator-token-32b",
          "x-forwarded-for": "198.51.100.42",
        },
        body: JSON.stringify({
          title: "The Nines Portland | Downtown Hotel",
          propertyName: "The Nines",
          city: "Portland",
          state: "OR",
        }),
      });

    const okRes = await POST(makeReq());
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      suggestions: Array<{ text: string; charCount: number; pixelWidth: number; status: string }>;
    };
    expect(body.suggestions).toHaveLength(3);
    for (const item of body.suggestions) {
      expect(item.pixelWidth).toBe(calculatePixelWidth(item.text));
      expect(item.charCount).toBe(item.text.length);
      expect(["Optimal", "Warning", "Over Budget"]).toContain(item.status);
    }

    // Consume remaining 19 requests (limit is 20/hr), then verify 21st gets 429
    for (let i = 0; i < 19; i += 1) {
      const r = await POST(makeReq());
      expect(r.status).toBe(200);
    }
    const blocked = await POST(makeReq());
    expect(blocked.status).toBe(429);
  });
});
