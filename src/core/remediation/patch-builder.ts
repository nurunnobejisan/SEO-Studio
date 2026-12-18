import type { ActiveAuditContext } from "../context/audit-bus";

export interface RemediationPatchBundle {
  llmsTxt: string;
  robotsTxt: string;
  schemaJsonLd: string;
  metaFixesHtml: string;
}

export function buildRemediationPatches(ctx: ActiveAuditContext): RemediationPatchBundle {
  const llmsTxt = [
    `# ${ctx.domain}`,
    "",
    `> ${ctx.metaDescription || ctx.title}`,
    "",
    "## Primary Page",
    `- [${ctx.title || ctx.domain}](${ctx.canonical || ctx.url})`,
    ...ctx.headings.slice(0, 8).map((h) => `- H${h.level}: ${h.text}`),
  ].join("\n");

  const robotsTxt = [
    "User-agent: *",
    "Allow: /",
    "",
    "User-agent: GPTBot",
    "Allow: /",
    "",
    "User-agent: ClaudeBot",
    "Allow: /",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "",
    "User-agent: Google-Extended",
    "Allow: /",
  ].join("\n");

  const schemaJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": ctx.jsonLdTypes[0] || "WebSite",
      name: ctx.title || ctx.domain,
      url: ctx.canonical || ctx.url,
      description: ctx.metaDescription,
    },
    null,
    2
  );

  const metaFixesHtml = [
    `<title>${ctx.title}</title>`,
    `<meta name="description" content="${ctx.metaDescription.replace(/"/g, "&quot;")}" />`,
    `<link rel="canonical" href="${ctx.canonical || ctx.url}" />`,
  ].join("\n");

  return { llmsTxt, robotsTxt, schemaJsonLd, metaFixesHtml };
}
