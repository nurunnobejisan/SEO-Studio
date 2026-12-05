import { describe, expect, it, vi, beforeEach } from "vitest";
import { parseReferringDomainsMatrix } from "./parser";
import { mergeReferringDomainRows, filterByAscore, sortReferringDomains } from "./merge";
import { buildReferringDomainsFilename } from "./filename";
import { runReferringDomainsConversion } from "./run";

vi.mock("@/lib/security/egress", () => ({
  safeFetch: vi.fn(),
  readTextCapped: vi.fn(),
  EgressBlockedError: class EgressBlockedError extends Error {},
}));

vi.mock("node:dns/promises", () => ({
  default: { lookup: vi.fn() },
  lookup: vi.fn(),
}));

import * as egress from "@/lib/security/egress";
import dns from "node:dns/promises";

const asMock = (fn: unknown) => fn as unknown as ReturnType<typeof vi.fn>;

function makeWorkbookBytes() {
  // Build a minimal CSV-like matrix through the parser by using the matrix path in tests.
  return null;
}

describe("semrush referring domains", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("removes ascore below threshold and keeps ascore 6 by default", () => {
    const rows = [
      { "Domain ascore": 5, Domain: "low.example", Backlinks: 1, "IP Address": "", Country: "", "First seen": "2026-01-01", "Last seen": "2026-01-02" },
      { "Domain ascore": 6, Domain: "ok.example", Backlinks: 2, "IP Address": "", Country: "", "First seen": "2026-01-01", "Last seen": "2026-01-02" },
    ];
    const { kept, removed } = filterByAscore(rows, 6);
    expect(kept.map((r) => r.Domain)).toEqual(["ok.example"]);
    expect(removed).toHaveLength(1);
    expect(removed[0].domain).toBe("low.example");
  });

  it("merges duplicate domains (case-insensitive) with sum/min/max rules", () => {
    const merged = mergeReferringDomainRows([
      { "Domain ascore": 8, Domain: "Example.COM", Backlinks: 2, "IP Address": "1.1.1.1", Country: "US", "First seen": "2026-02-01", "Last seen": "2026-03-01" },
      { "Domain ascore": 12, Domain: "example.com ", Backlinks: 5, "IP Address": "2.2.2.2", Country: "CA", "First seen": "2026-01-15", "Last seen": "2026-04-01" },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      Domain: "example.com",
      "Domain ascore": 12,
      Backlinks: 7,
      "First seen": "2026-01-15",
      "Last seen": "2026-04-01",
      "IP Address": "2.2.2.2",
      Country: "CA",
    });
  });

  it("sorts by ascore desc then first seen oldest first", () => {
    const sorted = sortReferringDomains([
      { "Domain ascore": 10, Domain: "b.example", Backlinks: 1, "IP Address": "", Country: "", "First seen": "2026-02-01", "Last seen": "2026-02-01" },
      { "Domain ascore": 10, Domain: "a.example", Backlinks: 1, "IP Address": "", Country: "", "First seen": "2025-01-01", "Last seen": "2026-02-01" },
      { "Domain ascore": 20, Domain: "z.example", Backlinks: 1, "IP Address": "", Country: "", "First seen": "2026-01-01", "Last seen": "2026-02-01" },
    ]);
    expect(sorted.map((r) => r.Domain)).toEqual(["z.example", "a.example", "b.example"]);
  });

  it("classifies valid, unverified, and invalid domains", async () => {
    asMock(dns.lookup).mockImplementation(async (domain: string) => {
      if (domain === "nodns.example") throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
      return [{ address: "93.184.216.34", family: 4 }];
    });
    asMock(egress.safeFetch).mockImplementation(async (url: string) => {
      if (url.startsWith("https://valid.example")) {
        return { response: new Response("<html><head><title>Real Site</title></head><body><main><h1>Hello</h1><p>" + "Real content ".repeat(20) + "</p></main></body></html>", { status: 200, headers: { "content-type": "text/html" } }), finalUrl: url, requestedUrl: url, redirects: [] };
      }
      if (url.startsWith("https://blocked.example")) {
        return { response: new Response("<html><title>Just a moment...</title><body>Cloudflare</body></html>", { status: 403, headers: { "content-type": "text/html" } }), finalUrl: url, requestedUrl: url, redirects: [] };
      }
      if (url.startsWith("http://blocked.example")) {
        return { response: new Response("<html><title>Just a moment...</title><body>Cloudflare</body></html>", { status: 403, headers: { "content-type": "text/html" } }), finalUrl: url, requestedUrl: url, redirects: [] };
      }
      if (url.startsWith("https://parked.example") || url.startsWith("http://parked.example")) {
        return { response: new Response("<html><head><title>Domain for sale</title></head><body>This domain is for sale. Buy this domain now.</body></html>", { status: 200, headers: { "content-type": "text/html" } }), finalUrl: url, requestedUrl: url, redirects: [] };
      }
      return { response: new Response("not found", { status: 404, headers: { "content-type": "text/plain" } }), finalUrl: url, requestedUrl: url, redirects: [] };
    });
    asMock(egress.readTextCapped).mockImplementation(async (res: Response) => await res.text());

    const csv = [
      "Domain ascore,Domain,Backlinks,IP Address,Country,First seen,Last seen",
      "10,valid.example,1,1.1.1.1,US,2026-01-01,2026-01-02",
      "10,blocked.example,1,1.1.1.1,US,2026-01-01,2026-01-02",
      "10,parked.example,1,1.1.1.1,US,2026-01-01,2026-01-02",
      "10,nodns.example,1,1.1.1.1,US,2026-01-01,2026-01-02",
    ].join("\n");

    const result = await runReferringDomainsConversion({
      propertyName: "Test Property",
      files: [{ name: "refdomains.csv", bytes: new TextEncoder().encode(csv).buffer }],
      ascoreThreshold: 6,
      checkValidity: true,
    });

    expect(result.rows.map((r) => r.Domain)).toEqual(["blocked.example", "valid.example"]);
    expect(result.summary.removedInvalid).toBe(2);
    expect(result.summary.unverified).toBe(1);
    expect(result.summary.validityChecked).toBe(true);
    const reasons = Object.fromEntries(result.removed.map((r) => [r.domain, r.reason]));
    expect(reasons["nodns.example"]).toMatch(/DNS/i);
    expect(reasons["parked.example"]).toMatch(/Parked|placeholder|for sale/i);
  });

  it("uses selected property in filename", () => {
    expect(buildReferringDomainsFilename("Residence Inn by Marriott Houston Westchase on Westheimer")).toBe(
      "Residence Inn by Marriott Houston Westchase on Westheimer - Referring Domains.xlsx",
    );
  });

  it("blocks missing property name", async () => {
    await expect(
      runReferringDomainsConversion({
        propertyName: "   ",
        files: [{ name: "refdomains.csv", bytes: new TextEncoder().encode("Domain ascore,Domain\n10,example.com").buffer }],
      }),
    ).rejects.toThrow(/Select a property/i);
  });

  it("rejects wrong/missing required columns", () => {
    expect(() => parseReferringDomainsMatrix("bad.xlsx", [["Foo", "Bar"], ["1", "2"]])).toThrow(/missing required columns/i);
  });

  it("labels run as validity not checked when network is offline", async () => {
    asMock(dns.lookup).mockRejectedValue(Object.assign(new Error("EAI_AGAIN"), { code: "EAI_AGAIN" }));
    asMock(egress.safeFetch).mockRejectedValue(new Error("fetch failed"));
    asMock(egress.readTextCapped).mockResolvedValue("");

    const csv = [
      "Domain ascore,Domain,Backlinks,IP Address,Country,First seen,Last seen",
      "10,example.com,1,1.1.1.1,US,2026-01-01,2026-01-02",
    ].join("\n");

    const result = await runReferringDomainsConversion({
      propertyName: "Test Property",
      files: [{ name: "refdomains.csv", bytes: new TextEncoder().encode(csv).buffer }],
      checkValidity: true,
    });

    expect(result.summary.validityChecked).toBe(false);
    expect(result.summary.keptRows).toBe(1);
    expect(result.rows[0].Domain).toBe("example.com");
  });
});
