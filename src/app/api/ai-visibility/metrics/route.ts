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

export async function GET(req: NextRequest) {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (!pythonServiceConfig()) {
    return NextResponse.json(
      {
        ok: true,
        mode: "deterministic_ts",
        metrics: [],
        note: "Deterministic TypeScript mode active (Python service not configured).",
      },
      { status: 200, headers: NO_STORE },
    );
  }
  const { searchParams } = new URL(req.url);
  const qs = searchParams.toString();
  const path = qs ? `/v1/geo-visibility/metrics?${qs}` : "/v1/geo-visibility/metrics";
  try {
    const data = await callPythonServiceJson(path, { method: "GET" });
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err) {
    const status = err instanceof PythonServiceError ? err.status : 502;
    return NextResponse.json(
      { error: "Failed to fetch metrics", details: err instanceof Error ? err.message : String(err) },
      { status, headers: NO_STORE },
    );
  }
}
