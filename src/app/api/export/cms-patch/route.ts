import { NextResponse } from "next/server";

interface PatchInput {
  domain?: string;
  targetUrl?: string;
  cms?: string;
  title?: string;
  metaDescription?: string;
  llmsTxtFound?: boolean;
  hasSchema?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as PatchInput;
    const domain = body?.domain || "example.com";
    const targetUrl = body?.targetUrl || `https://${domain}`;
    const cms = body?.cms || "universal";

    const patches: Array<{ type: string; target: string; action: string; payload: string }> = [];

    if (!body.title || body.title.length > 60) {
      patches.push({
        type: "meta-title",
        target: "<title>",
        action: "Trim or set concise title (<= 580px / ~55-60 chars)",
        payload: `${domain} — Official Site & Services`,
      });
    }

    if (!body.metaDescription || body.metaDescription.length > 155) {
      patches.push({
        type: "meta-description",
        target: 'meta[name="description"]',
        action: "Set clear 135-155 char meta description",
        payload: `Explore verified services, guides, and official resources from ${domain}.`,
      });
    }

    if (!body.llmsTxtFound) {
      patches.push({
        type: "ai-readiness",
        target: "/llms.txt",
        action: "Publish /llms.txt at site root",
        payload: `# ${domain}\n> Official machine-readable summary for AI assistants.\n\n- Primary URL: ${targetUrl}\n`,
      });
    }

    if (!body.hasSchema) {
      patches.push({
        type: "json-ld",
        target: 'script[type="application/ld+json"]',
        action: "Add Organization JSON-LD",
        payload: JSON.stringify(
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: domain,
            url: targetUrl,
          },
          null,
          2
        ),
      });
    }

    return NextResponse.json({
      domain,
      cms,
      generatedAt: new Date().toISOString(),
      patchCount: patches.length,
      patches,
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
}
