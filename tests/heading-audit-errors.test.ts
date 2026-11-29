import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { crawlWebsiteHeadings } from "@/core/heading-audit/crawler.ts";
import { UnresolvedPagesAlert } from "@/components/data/UnresolvedPagesAlert.tsx";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock("@/lib/security/egress.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/egress.ts")>();
  return {
    ...actual,
    assertEgressAllowed: vi.fn(async (url: string) => url),
    readTextCapped: vi.fn(async (res: Response) => res.text()),
    safeFetch: fetchMock,
  };
});

describe("heading audit crawler", () => {
  it("does not claim clean headings when zero pages were audited", async () => {
    fetchMock.mockResolvedValue({
      response: new Response("", { status: 403 }),
      requestedUrl: "https://www.example.com/",
      finalUrl: "https://www.example.com/",
      redirects: [],
    });
    const { summary, pages } = await crawlWebsiteHeadings("https://www.example.com/", {
      startUrl: "https://www.example.com/",
      maxPages: 5,
      delayMs: 0,
      enableSitemaps: false,
    });
    expect(pages).toEqual([]);
    expect(summary.totalPagesAudited).toBe(0);
    expect(summary.unresolvedErrors[0]).toContain("HTTP 403");
    expect(summary.topFindings.join(" ")).toContain("No pages could be audited");
    expect(summary.topFindings.join(" ")).not.toContain("clean, logical");
  });

  it("still reports clean headings for a genuinely audited page", async () => {
    fetchMock.mockResolvedValue({
      response: new Response('<html><head><title>T</title></head><body><h1>H</h1></body></html>', {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
      requestedUrl: "https://www.example.com/",
      finalUrl: "https://www.example.com/",
      redirects: [],
    });
    const { summary } = await crawlWebsiteHeadings("https://www.example.com/", {
      startUrl: "https://www.example.com/",
      maxPages: 1,
      delayMs: 0,
      enableSitemaps: false,
    });
    expect(summary.totalPagesAudited).toBe(1);
    expect(summary.unresolvedErrors).toEqual([]);
    expect(summary.topFindings.join(" ")).toContain("clean, logical");
  });
});

describe("unresolved pages alert", () => {
  it("lists every failed URL with its status", () => {
    const html = renderToStaticMarkup(
      createElement(UnresolvedPagesAlert, {
        errors: ["https://a.example (HTTP 403)", "https://b.example (HTTP 500)"],
      }),
    );
    expect(html).toContain("https://a.example (HTTP 403)");
    expect(html).toContain("https://b.example (HTTP 500)");
    expect(html).toContain("could not be audited");
  });

  it("renders nothing when there were no errors", () => {
    expect(renderToStaticMarkup(createElement(UnresolvedPagesAlert, { errors: [] }))).toBe("");
  });
});
