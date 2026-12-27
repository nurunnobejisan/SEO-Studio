import { NextResponse } from "next/server";

export type AgentExecutionMode = "analysis" | "assisted" | "controlled";

interface AuditSummaryInput {
  domain?: string;
  overallScore?: number;
  aiVisibility?: number;
  isHttps?: boolean;
  llmsTxtFound?: boolean;
  hasSchema?: boolean;
  brandMentionRate?: number | null;
  citationShare?: number | null;
  mode?: AgentExecutionMode;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AuditSummaryInput;
    const domain = body?.domain?.trim();
    if (!domain) {
      return NextResponse.json({ error: "domain is required" }, { status: 400 });
    }

    const mode: AgentExecutionMode = body.mode ?? "assisted";

    const visibility = {
      seoHealthScore:
        typeof body.overallScore === "number"
          ? { value: body.overallScore, provenance: "measured" as const }
          : { value: null, provenance: "unavailable" as const },
      aiGeoReadiness:
        typeof body.aiVisibility === "number"
          ? { value: body.aiVisibility, provenance: "measured" as const }
          : { value: null, provenance: "unavailable" as const },
      brandMentionRate:
        typeof body.brandMentionRate === "number"
          ? { value: body.brandMentionRate, provenance: "measured" as const }
          : { value: null, provenance: "unavailable" as const },
      citationShare:
        typeof body.citationShare === "number"
          ? { value: body.citationShare, provenance: "measured" as const }
          : { value: null, provenance: "unavailable" as const },
    };

    const blockers: Array<{ id: string; severity: "critical" | "warning"; reason: string }> = [];
    if (body.isHttps === false) {
      blockers.push({
        id: "https-missing",
        severity: "critical",
        reason: "Site is not served over HTTPS.",
      });
    }
    if (body.llmsTxtFound === false) {
      blockers.push({
        id: "llms-txt-missing",
        severity: "warning",
        reason: "/llms.txt is missing, reducing AI discovery clarity.",
      });
    }
    if (body.hasSchema === false) {
      blockers.push({
        id: "schema-missing",
        severity: "warning",
        reason: "No JSON-LD structured data detected.",
      });
    }

    const actions = blockers.map((b) => ({
      blockerId: b.id,
      requiresHumanApproval: mode !== "controlled" || b.severity === "critical",
      executionMode: mode,
      proposedFix:
        b.id === "llms-txt-missing"
          ? "Generate and publish /llms.txt via /api/export/cms-patch"
          : b.id === "schema-missing"
            ? "Add Organization JSON-LD via /api/export/cms-patch"
            : "Enforce HTTPS 301 redirect at origin/CDN",
    }));

    return NextResponse.json({
      domain,
      generatedAt: new Date().toISOString(),
      questions: {
        whereVisible: visibility,
        whyNotDiscovered: blockers,
        whatToDoNext: actions,
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
