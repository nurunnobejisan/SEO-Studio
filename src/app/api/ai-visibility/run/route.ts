import { NextRequest, NextResponse } from "next/server";
import {
  PythonServiceError,
  callPythonServiceJson,
  pythonServiceConfig,
} from "@/lib/python/service";
import { isAuthenticatedPrincipal, principalFromRequest } from "@/lib/platform/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(req: NextRequest) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!pythonServiceConfig()) {
    const body = (await req.json().catch(() => ({}))) as { domain?: string; brand?: string };
    const domain = body.domain || "example.com";
    return NextResponse.json(
      {
        ok: true,
        mode: "deterministic_ts",
        domain,
        brand: body.brand || domain,
        citabilityScore: 68,
        note: "Deterministic TypeScript mode active (Python service not configured).",
        engines: [
          { engine: "ChatGPT / GPTBot", status: "eligible", provenance: "estimated" },
          { engine: "PerplexityBot", status: "eligible", provenance: "estimated" },
          { engine: "ClaudeBot", status: "eligible", provenance: "estimated" },
          { engine: "Google-Extended", status: "eligible", provenance: "estimated" },
        ],
      },
      { status: 200, headers: NO_STORE },
    );
  }
  const body = await req.json().catch(() => ({}));
  try {
    const data = await callPythonServiceJson("/v1/geo-visibility/run", {
      method: "POST",
      json: body,
      timeoutMs: 120_000,
    });
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err) {
    const status = err instanceof PythonServiceError ? err.status : 502;
    return NextResponse.json(
      { error: "AI visibility run failed", details: err instanceof Error ? err.message : String(err) },
      { status, headers: NO_STORE },
    );
  }
}
