import { describe, expect, it } from "vitest";
import { runQuickOnPageAudit } from "@/core/tools/quick-audit";

interface LiteNode {
  tagName: string;
  attrs: Record<string, string>;
  textContent: string;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-z0-9:_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(raw)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = val;
  }
  return attrs;
}

function makeLiteNode(tagName: string, attrs: Record<string, string>, textContent: string): LiteNode {
  return {
    tagName: tagName.toUpperCase(),
    attrs,
    textContent,
    getAttribute(name: string) {
      const key = name.toLowerCase();
      return key in attrs ? attrs[key] : null;
    },
    hasAttribute(name: string) {
      return name.toLowerCase() in attrs;
    },
  };
}

function parseTestHtml(html: string): Document {
  const htmlTagMatch = html.match(/<html\b([^>]*)>/i);
  const htmlAttrs = htmlTagMatch ? parseAttributes(htmlTagMatch[1]) : {};
  const documentElement = makeLiteNode("html", htmlAttrs, "");

  const nodes: LiteNode[] = [];
  const tokenRegex =
    /<(title|script|h[1-6]|a)\b([^>]*)>([\s\S]*?)<\/\1>|<(meta|link|img)\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[1]) {
      const tag = match[1];
      const attrs = parseAttributes(match[2] ?? "");
      const inner = (match[3] ?? "").replace(/<[^>]+>/g, " ");
      nodes.push(makeLiteNode(tag, attrs, inner));
    } else if (match[4]) {
      const tag = match[4];
      const attrs = parseAttributes(match[5] ?? "");
      nodes.push(makeLiteNode(tag, attrs, ""));
    }
  }

  function matchSelector(node: LiteNode, sel: string): boolean {
    const s = sel.trim().toLowerCase();
    if (s === "h1, h2, h3, h4, h5, h6") {
      return /^h[1-6]$/i.test(node.tagName);
    }
    if (s === "a[href]") {
      return node.tagName === "A" && node.hasAttribute("href");
    }
    if (s === 'script[type="application/ld+json" i]') {
      return (
        node.tagName === "SCRIPT" &&
        (node.getAttribute("type") ?? "").toLowerCase() === "application/ld+json"
      );
    }
    return node.tagName.toLowerCase() === s;
  }

  const docLike = {
    documentElement,
    querySelector(selector: string) {
      return nodes.find((n) => matchSelector(n, selector)) ?? null;
    },
    querySelectorAll(selector: string) {
      return nodes.filter((n) => matchSelector(n, selector));
    },
  };

  return docLike as unknown as Document;
}

describe("B3 — Basic On-Page Audit core logic", () => {
  it("passes all 12 checks and scores 100 on a well-formed HTML document", () => {
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>The Nines Hotel | Downtown Portland Hotel</title>
    <meta name="description" content="Explore boutique rooms, rooftop dining, and downtown Portland event venues at The Nines Hotel." />
    <link rel="canonical" href="https://www.thenines.com/" />
    <meta name="robots" content="index, follow" />
    <meta property="og:title" content="The Nines Hotel" />
    <meta property="og:description" content="Downtown Portland boutique hotel." />
    <meta property="og:image" content="https://www.thenines.com/hero.jpg" />
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Hotel","name":"The Nines"}</script>
  </head>
  <body>
    <a href="/rooms">Rooms</a>
    <a href="https://www.thenines.com/dining">Dining</a>
    <a href="https://visitportland.com/">Portland Guide</a>
    <h1>The Nines Hotel Portland</h1>
    <h2>Guest Rooms</h2>
    <h3>King Suites</h3>
    <img src="/suite.jpg" alt="King suite interior in downtown Portland" />
    <img src="/divider.svg" alt="" />
  </body>
</html>`;

    const report = runQuickOnPageAudit(html, {
      baseUrl: "https://www.thenines.com/",
      parseDocument: parseTestHtml,
    });

    expect(report.score).toBe(100);
    expect(report.summary.failCount).toBe(0);
    expect(report.summary.warnCount).toBe(0);
    expect(report.summary.h1Count).toBe(1);
    expect(report.summary.missingAltImages).toBe(0);
    expect(report.summary.internalLinks).toBe(2);
    expect(report.summary.externalLinks).toBe(1);
  });

  it("detects missing/broken metadata, multiple H1s, skipped heading levels, missing alt, noindex, and invalid JSON-LD", () => {
    const html = `<!doctype html>
<html>
  <head>
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="/relative-path" />
    <script type="application/ld+json">{ bad json </script>
  </head>
  <body>
    <h1>First Heading</h1>
    <h1>Second Heading</h1>
    <h3>Skipped from H1 to H3</h3>
    <img src="/a.jpg" />
    <img src="/b.jpg" role="presentation" />
    <a href="https://otherdomain.com/out">External</a>
  </body>
</html>`;

    const report = runQuickOnPageAudit(html, {
      baseUrl: "https://www.example.com/",
      parseDocument: parseTestHtml,
    });

    const byId = Object.fromEntries(report.checks.map((c) => [c.id, c]));
    expect(byId["title"]?.status).toBe("fail");
    expect(byId["meta-description"]?.status).toBe("fail");
    expect(byId["single-h1"]?.status).toBe("fail");
    expect(byId["heading-hierarchy"]?.status).toBe("warn");
    expect(byId["images-alt"]?.status).toBe("fail");
    expect(report.summary.missingAltImages).toBe(1);
    expect(byId["canonical"]?.status).toBe("warn");
    expect(byId["robots"]?.status).toBe("warn");
    expect(byId["viewport"]?.status).toBe("fail");
    expect(byId["lang"]?.status).toBe("fail");
    expect(byId["json-ld"]?.status).toBe("fail");
    expect(byId["open-graph"]?.status).toBe("fail");
    expect(byId["links"]?.status).toBe("warn");
    expect(report.summary.internalLinks).toBe(0);
    expect(report.summary.externalLinks).toBe(1);

    const expectedScore = Math.round((report.totalEarned / report.totalWeight) * 100);
    expect(report.score).toBe(expectedScore);
    expect(report.score).toBeLessThan(30);
  });
});
