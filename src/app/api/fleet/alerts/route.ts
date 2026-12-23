import { NextResponse } from "next/server";

interface SnapshotInput {
  domain?: string;
  overallScore?: number;
  aiVisibility?: number;
  isNoindex?: boolean;
  llmsTxtFound?: boolean;
  jsonLdCount?: number;
}

export interface FleetAlert {
  id: string;
  severity: "critical" | "warning";
  message: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      baseline?: SnapshotInput;
      current?: SnapshotInput;
    };
    const baseline = body?.baseline;
    const current = body?.current;

    if (!baseline || !current) {
      return NextResponse.json(
        { error: "Both baseline and current snapshots are required." },
        { status: 400 }
      );
    }

    const alerts: FleetAlert[] = [];

    if (!baseline.isNoindex && current.isNoindex) {
      alerts.push({
        id: "regression-noindex",
        severity: "critical",
        message: "Accidental noindex directive detected on target property.",
      });
    }

    if ((baseline.jsonLdCount ?? 0) > 0 && (current.jsonLdCount ?? 0) === 0) {
      alerts.push({
        id: "regression-schema-dropped",
        severity: "critical",
        message: "All JSON-LD structured data blocks were removed.",
      });
    }

    if (baseline.llmsTxtFound && !current.llmsTxtFound) {
      alerts.push({
        id: "regression-llms-removed",
        severity: "warning",
        message: "/llms.txt is no longer accessible for AI crawlers.",
      });
    }

    if (
      typeof baseline.overallScore === "number" &&
      typeof current.overallScore === "number" &&
      baseline.overallScore - current.overallScore > 10
    ) {
      alerts.push({
        id: "regression-score-drop",
        severity: "warning",
        message: `Overall SEO score dropped by ${baseline.overallScore - current.overallScore} points.`,
      });
    }

    return NextResponse.json({
      domain: current.domain || baseline.domain || "unknown",
      checkedAt: new Date().toISOString(),
      alertCount: alerts.length,
      alerts,
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
}
