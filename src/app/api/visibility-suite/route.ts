import { NextRequest, NextResponse } from "next/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Self-hosted VisibilitySuite-compatible contract (Phase 3).
 *
 * - `export_payload`: builds a portable JSON batch that can be downloaded and
 *   uploaded manually. No network call.
 * - `import_report`: imports an operator-supplied report snapshot. No network
 *   call, and never invents a score when the snapshot does not contain one.
 * - `sync_api`: reports unavailable (`503`). Direct API sync to a hosted
 *   visibility service is disabled in self-hosted mode; use file import.
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();
    const {
      action = "export_payload", // "export_payload" | "sync_api" | "import_report"
      property = {},
      prompts = [],
      competitors = [],
      rawReport = null,
    } = payload ?? {};

    // No default property, competitor or prompt is injected. The browser sends
    // the operator-supplied batch; an empty batch stays empty.
    const activePrompts = Array.isArray(prompts) ? prompts : [];
    const activeCompetitors = Array.isArray(competitors) ? competitors : [];

    // 1. Export Batch Payload for manual upload
    if (action === "export_payload") {
      if (!property.name || !property.url) {
        return NextResponse.json(
          { error: "A property name and URL are required before exporting a prompt batch." },
          { status: 400, headers: NO_STORE },
        );
      }

      const batchPayload = {
        organization: {
          brandName: property.name,
          domain: property.url,
          city: property.city || "",
          state: property.state || "",
          source: "SEO Studio Templates",
        },
        promptsBatch: activePrompts.map((p: { prompt?: string; text?: string; category?: string; targetEngines?: string[] }) => ({
          text: p.prompt || p.text || "",
          category: p.category || "General Discovery",
          tags: ["hospitality", "local-seo", "geo-optimization"],
          engines: p.targetEngines || ["ChatGPT", "Perplexity", "Google AI Overviews"],
        })),
        competitors: activeCompetitors.map((c: { name: string; domain?: string }) => ({
          name: c.name,
          domain: c.domain || "",
        })),
        createdAt: new Date().toISOString(),
      };

      return NextResponse.json(
        {
          ok: true,
          action: "export_payload",
          batchPayload,
          summary: {
            property: property.name,
            promptCount: activePrompts.length,
            competitorCount: activeCompetitors.length,
          },
        },
        { headers: NO_STORE },
      );
    }

    // 2. Hosted sync is disabled — export the payload and import it manually.
    if (action === "sync_api") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Direct hosted visibility API sync is disabled in self-hosted mode. Use `export_payload` to download the batch and upload it manually, or `import_report` to import a report snapshot.",
        },
        { status: 503, headers: NO_STORE },
      );
    }

    // 3. Import Snapshot Report supplied by the operator
    if (action === "import_report") {
      if (!rawReport) {
        return NextResponse.json(
          { error: "No report data provided to import." },
          { status: 400, headers: NO_STORE },
        );
      }

      // Parse citation score and findings. Never invent a score: if the report
      // does not carry one, return null so the UI shows "not reported".
      const score = rawReport.score ?? rawReport.citationScore ?? null;
      const citations = rawReport.citations ?? rawReport.mentions ?? [];
      const engineBreakdown = rawReport.engineBreakdown ?? null;

      return NextResponse.json(
        {
          ok: true,
          action: "import_report",
          imported: {
            score,
            citations,
            engineBreakdown,
            timestamp: new Date().toISOString(),
          },
        },
        { headers: NO_STORE },
      );
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400, headers: NO_STORE });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to process visibility report import.";
    return NextResponse.json({ error: msg }, { status: 500, headers: NO_STORE });
  }
}
