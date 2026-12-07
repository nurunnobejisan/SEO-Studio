import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fetchGoSnapshot } from "@/lib/crawler/go-client";

const fixture = JSON.parse(
  fs.readFileSync(
    new URL("../../../contracts/fixtures/page-snapshot.sample.json", import.meta.url),
    "utf8",
  ),
) as unknown;

describe("fetchGoSnapshot", () => {
  it("sends an authenticated bounded request and validates the snapshot", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({
        Authorization: "Bearer secret",
        Accept: "application/json",
      });
      expect(JSON.parse(String(init?.body))).toEqual({
        url: "https://example.com/en/",
        maxPages: 1,
        maxDepth: 0,
      });
      return Response.json({
        snapshots: [fixture],
        provenance: { title: "measured", renderedWidth: "unavailable" },
      });
    });
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);

    try {
      const result = await fetchGoSnapshot("https://example.com/en/", {
        baseUrl: "http://crawler.internal/",
        token: "secret",
        fetcher,
      });
      expect(result?.snapshot.url).toBe("https://example.com/en/");
      expect(result?.provenance.title).toBe("measured");
      expect(fetcher).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
    }
  });

  it("falls back when the sidecar response fails Zod validation", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ snapshots: [{ ...(fixture as object), title: 12 }] }),
    );
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      await expect(
        fetchGoSnapshot("https://example.com/en/", { baseUrl: "http://crawler.internal", fetcher }),
      ).resolves.toBeNull();
      expect(warning).toHaveBeenCalledWith(
        "[crawler] Go sidecar unavailable; falling back to TypeScript crawler",
        expect.objectContaining({ url: "https://example.com/en/" }),
      );
    } finally {
      warning.mockRestore();
    }
  });

  it("falls back when the sidecar is unreachable", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("connection refused");
    });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      await expect(
        fetchGoSnapshot("https://example.com/en/", { baseUrl: "http://crawler.internal", fetcher }),
      ).resolves.toBeNull();
      expect(warning).toHaveBeenCalledOnce();
    } finally {
      warning.mockRestore();
    }
  });

  it("falls back when the sidecar request times out", async () => {
    const fetcher = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        }),
    );
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    try {
      await expect(
        fetchGoSnapshot("https://example.com/en/", {
          baseUrl: "http://crawler.internal",
          timeoutMs: 1,
          fetcher,
        }),
      ).resolves.toBeNull();
      expect(warning).toHaveBeenCalledOnce();
    } finally {
      warning.mockRestore();
    }
  });

  it("uses the TypeScript crawler without making a request when the URL is unset", async () => {
    const fetcher = vi.fn();
    await expect(
      fetchGoSnapshot("https://example.com/en/", { baseUrl: "", fetcher }),
    ).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
