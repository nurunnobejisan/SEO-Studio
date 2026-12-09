import { NextRequest, NextResponse } from "next/server";
import { runFullWebsiteAudit } from "@/core/full-audit";
import { UrlValidationError } from "@/core/crawler";
import { PUBLIC_AUDIT_HEADER, isPublicAuditModeEnabled } from "@/lib/security/operator";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetUrl = (body.targetUrl || "").trim();

    if (!targetUrl) {
      return NextResponse.json(
        { error: "Target URL is required (e.g., https://example.com)" },
        { status: 400 }
      );
    }

    const publicAudit = isPublicAuditModeEnabled() && req.headers.get(PUBLIC_AUDIT_HEADER) === "1";
    const report = await runFullWebsiteAudit({
      targetUrl,
      maxPages: publicAudit
        ? Math.min(25, typeof body.maxPages === "number" ? Math.max(1, body.maxPages) : 25)
        : typeof body.maxPages === "number" ? body.maxPages : 25,
      enableSubdomains: Boolean(body.enableSubdomains),
      // Public audits stay deterministic: no Search Console credentials and no
      // synthetic/simulated numbers, even when the server has both configured.
      includeGsc: publicAudit ? false : body.includeGsc !== false,
      includeGeo: body.includeGeo !== false,
      allowSimulated: publicAudit || body.allowSimulated === false ? false : undefined,
    });

    return NextResponse.json({
      success: true,
      report,
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const status = err instanceof UrlValidationError ? 400 : 500;
    return NextResponse.json(
      { error: "Failed to execute full website audit", details: errorMsg },
      { status }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get("targetUrl") || "https://example.com";
    const publicAudit = isPublicAuditModeEnabled() && req.headers.get(PUBLIC_AUDIT_HEADER) === "1";

    const report = await runFullWebsiteAudit({
      targetUrl,
      maxPages: 10,
      includeGsc: publicAudit ? false : undefined,
      allowSimulated: publicAudit ? false : undefined,
    });

    return NextResponse.json({
      success: true,
      report,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch audit sample", details: String(err) },
      { status: 500 }
    );
  }
}
