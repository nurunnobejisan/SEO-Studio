import { describe, expect, it } from "vitest";
import { decodeSharePayload, encodeSharePayload } from "../src/core/share/codec";
import { buildRemediationPatches } from "../src/core/remediation/patch-builder";
import { generateWpMuPluginPhp } from "../src/core/remediation/wp-mu-plugin";
import type { ActiveAuditContext } from "../src/core/context/audit-bus";

describe("v4.0 share codec", () => {
  it("round-trips SharePayload cleanly", () => {
    const encoded = encodeSharePayload({
      domain: "example.com",
      url: "https://example.com",
      seoScore: 90,
      geoScore: 80,
      findings: [{ title: "Missing JSON-LD", severity: "critical", fix: "Add schema" }],
    });
    const decoded = decodeSharePayload(encoded);
    expect(decoded?.domain).toBe("example.com");
    expect(decoded?.seoScore).toBe(90);
    expect(decoded?.findings).toHaveLength(1);
  });
});

describe("v4.0 remediation", () => {
  it("builds llms.txt, robots.txt, JSON-LD, and sanitized WP MU-Plugin PHP", () => {
    const ctx: ActiveAuditContext = {
      url: "https://example.com/",
      domain: "example.com",
      cms: "wordpress",
      crawledAt: "2026-12-16T00:00:00Z",
      title: "Example Site",
      metaDescription: "Example description",
      canonical: "https://example.com/",
      headings: [{ level: 1, text: "Welcome" }],
      jsonLdTypes: ["WebSite"],
      missingEntities: [],
      auditFindings: [],
      provenanceMap: {},
    };
    const patches = buildRemediationPatches(ctx);
    expect(patches.llmsTxt).toContain("# example.com");
    expect(patches.robotsTxt).toContain("GPTBot");
    const php = generateWpMuPluginPhp({
      domain: "example.com",
      canonical: ctx.canonical,
      schemaJsonLd: patches.schemaJsonLd,
    });
    expect(php).toContain("ABSPATH");
    expect(php).toContain("application/ld+json");
  });
});
