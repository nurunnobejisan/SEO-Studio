import { describe, expect, it } from "vitest";
import { parseStudioPageHtml } from "../src/lib/studio-html-parser";
import {
  isBlockedAuditHost,
  isDisallowedBinaryContentType,
  validatePublicAuditUrl,
} from "../src/lib/security/crawl-validator";

describe("Production Polish — SSRF URL Validation, Binary Guardrails, and HTML Parser", () => {
  it("normalizes valid bare domains and HTTPS URLs cleanly", () => {
    const bare = validatePublicAuditUrl("graaho.com");
    expect(bare.ok).toBe(true);
    if (bare.ok) {
      expect(bare.normalizedUrl).toBe("https://graaho.com/");
      expect(bare.hostname).toBe("graaho.com");
    }

    const withWww = validatePublicAuditUrl("  https://www.example.org/pricing?ref=nav  ");
    expect(withWww.ok).toBe(true);
    if (withWww.ok) {
      expect(withWww.normalizedUrl).toBe("https://www.example.org/pricing?ref=nav");
      expect(withWww.hostname).toBe("example.org");
    }
  });

  it("rejects empty inputs, non-HTTP schemes, embedded credentials, and incomplete domains with clear messages", () => {
    expect(validatePublicAuditUrl("").ok).toBe(false);
    expect(validatePublicAuditUrl("javascript:alert(1)").ok).toBe(false);
    expect(validatePublicAuditUrl("file:///etc/passwd").ok).toBe(false);
    expect(validatePublicAuditUrl("https://admin:secret@example.com/").ok).toBe(false);
    expect(validatePublicAuditUrl("https://notadomain").ok).toBe(false);
  });

  it("blocks localhost, RFC1918 private IPs, link-local AWS metadata, CGNAT, and IPv6 loopback", () => {
    const blockedSamples = [
      "http://localhost:3000",
      "http://127.0.0.1:8080",
      "http://0.0.0.0",
      "http://10.0.0.5",
      "http://172.16.4.2",
      "http://172.31.255.1",
      "http://192.168.1.1",
      "http://169.254.169.254/latest/meta-data/",
      "http://100.64.0.1",
      "http://[::1]:3000",
      "http://[::ffff:127.0.0.1]",
      "https://printer.local",
      "https://metadata.google.internal",
    ];
    for (const url of blockedSamples) {
      expect(validatePublicAuditUrl(url).ok).toBe(false);
    }
    expect(isBlockedAuditHost("example.com")).toBe(false);
  });

  it("identifies binary content types so crawlers do not parse PDFs, archives, or media as HTML", () => {
    expect(isDisallowedBinaryContentType("application/pdf")).toBe(true);
    expect(isDisallowedBinaryContentType("image/webp")).toBe(true);
    expect(isDisallowedBinaryContentType("video/mp4")).toBe(true);
    expect(isDisallowedBinaryContentType("application/zip")).toBe(true);
    expect(isDisallowedBinaryContentType("text/html; charset=utf-8")).toBe(false);
    expect(isDisallowedBinaryContentType("application/xhtml+xml")).toBe(false);
  });

  it("parses HTML entities, og:title fallback, lazy data-src images, module scripts, and JSON-LD accurately", () => {
    const html = `<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <title></title>
          <meta property="og:title" content="Graaho &#8212; AI &amp; Cloud Engineering" />
          <meta name="description" content="Enterprise software &amp; data engineering&#x27;s hub." />
          <link rel="canonical" href="https://www.graaho.com/" />
          <script type="module" src="/_next/static/chunks/app.js"></script>
          <script src="/legacy-blocking.js"></script>
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Graaho"}</script>
        </head>
        <body>
          <main>
            <h1>AI &amp; Cloud Engineering</h1>
            <h2>Core Capabilities</h2>
            <p>We build reliable cloud platforms and search-ready web applications.</p>
            <img data-src="/assets/hero.webp" alt="Engineering team collaborating" />
            <a href="/services">Services</a>
            <a href="mailto:hello@graaho.com">Email Us</a>
          </main>
        </body>
      </html>`;

    const parsed = parseStudioPageHtml(html, "https://www.graaho.com/");
    expect(parsed.title).toBe("Graaho — AI & Cloud Engineering");
    expect(parsed.description).toBe("Enterprise software & data engineering's hub.");
    expect(parsed.canonical).toBe("https://www.graaho.com/");
    expect(parsed.headings).toHaveLength(2);
    expect(parsed.perf.headBlockingScripts).toBe(1); // module script excluded from blocking count
    expect(parsed.images).toHaveLength(1);
    expect(parsed.images[0]?.src).toBe("https://www.graaho.com/assets/hero.webp");
    expect(parsed.links).toHaveLength(1); // mailto excluded
    expect(parsed.jsonLdRaw).toHaveLength(1);
    expect(parsed.fullText).toContain("reliable cloud platforms");
  });
});
