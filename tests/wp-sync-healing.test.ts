import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildWpSignedHeaders,
  createRollbackStore,
  createWpPatchLedger,
  pushVerifiedWpPatch,
  rollbackWpPatch,
} from "../healing/index";

describe("healing <-> seo-studio-wp sync & one-click rollback", () => {
  it("computes HMAC-SHA256 headers matching SignatureVerifier.php", () => {
    const body = JSON.stringify({ post_id: 42, title: "Updated" });
    const headers = buildWpSignedHeaders({
      apiKey: "site_key_1",
      apiSecret: "super_secret_key",
      rawBody: body,
      timestamp: "1764680000",
      nonce: "0123456789abcdef0123456789abcdef",
    });

    const expected = createHmac("sha256", "super_secret_key")
      .update(`site_key_1\n1764680000\n0123456789abcdef0123456789abcdef\n${body}`, "utf8")
      .digest("hex");

    expect(headers["X-SeoStudio-Key"]).toBe("site_key_1");
    expect(headers["X-SeoStudio-Signature"]).toBe(expected);
  });

  it("blocks invalid JSON-LD and invalid llms.txt before making network calls", async () => {
    let called = 0;
    const ledger = createWpPatchLedger();
    const fetchImpl = async () => {
      called += 1;
      return new Response("{}", { status: 200 });
    };

    const badJsonLd = await pushVerifiedWpPatch({
      connection: {
        siteUrl: "https://wp.example.com",
        apiKey: "k",
        apiSecret: "s",
        fetchImpl,
      },
      patchId: "ptch_bad_jsonld",
      targetUrl: "https://wp.example.com/post",
      postId: 7,
      jsonLd: { "@type": "Product", name: "Shirt" }, // missing offers
      ledger,
    });
    expect(badJsonLd.ok).toBe(false);
    expect(badJsonLd.validationErrors[0]).toContain("offers");

    const badLlms = await pushVerifiedWpPatch({
      connection: {
        siteUrl: "https://wp.example.com",
        apiKey: "k",
        apiSecret: "s",
        fetchImpl,
      },
      patchId: "ptch_bad_llms",
      targetUrl: "https://wp.example.com/llms.txt",
      llmsTxt: "<html>not markdown</html>",
      ledger,
    });
    expect(badLlms.ok).toBe(false);
    expect(badLlms.validationErrors.length).toBeGreaterThan(0);
    expect(called).toBe(0);
  });

  it("pushes verified JSON-LD patch to /remediate, records revision, and performs one-click rollback", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; sig: string }> = [];
    const ledger = createWpPatchLedger();
    const rollbackStore = createRollbackStore();

    const fetchImpl = async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, body, sig: hdrs["X-SeoStudio-Signature"] ?? "" });

      if (url.endsWith("/wp-json/seo-studio/v1/remediate")) {
        return new Response(JSON.stringify({ applied: true, revision_id: 108 }), { status: 200 });
      }
      if (url.endsWith("/wp-json/seo-studio/v1/rollback")) {
        return new Response(
          JSON.stringify({ rolled_back: true, revision_id: 108, rollback_revision: 109 }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    };

    const connection = {
      siteUrl: "https://wp.example.com",
      apiKey: "site_abc",
      apiSecret: "sec_xyz",
      fetchImpl,
    };

    const push = await pushVerifiedWpPatch({
      connection,
      patchId: "ptch_1",
      targetUrl: "https://wp.example.com/hotel-dhaka",
      postId: 12,
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Hotel",
        name: "Dhaka Stay",
        address: { "@type": "PostalAddress", addressLocality: "Dhaka" },
      },
      ledger,
      rollbackStore,
    });

    expect(push.ok).toBe(true);
    expect(push.entry.wpRevisionId).toBe(108);
    expect(push.entry.rollbackSnapshotId).toBeTruthy();
    expect(calls[0]?.url).toBe("https://wp.example.com/wp-json/seo-studio/v1/remediate");
    expect(calls[0]?.sig).toMatch(/^[a-f0-9]{64}$/);

    const rb = await rollbackWpPatch({ connection, entry: push.entry, ledger });
    expect(rb.ok).toBe(true);
    expect(rb.entry.status).toBe("rolled_back");
    expect(rb.entry.rollbackRevisionId).toBe(109);
    expect(calls[1]?.url).toBe("https://wp.example.com/wp-json/seo-studio/v1/rollback");
    expect(calls[1]?.body).toEqual({ revision_id: 108 });
  });
});
