import { NextResponse } from "next/server";
import { google } from "googleapis";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const rawCreds = process.env.GSC_SERVICE_ACCOUNT_JSON;
    if (!rawCreds) {
      return NextResponse.json({
        ok: true,
        mode: "csv_fallback",
        note: "GSC_SERVICE_ACCOUNT_JSON not configured. Use CSV drag-and-drop in the Search Console tab.",
        rows: [],
      });
    }

    const body = (await req.json()) as { siteUrl?: string; startDate?: string; endDate?: string };
    if (!body?.siteUrl) {
      return NextResponse.json({ error: "Missing siteUrl" }, { status: 400 });
    }

    const credentials = JSON.parse(rawCreds) as { client_email: string; private_key: string };
    const auth = new google.auth.JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: ["https://www.googleapis.com/auth/webmasters.readonly"],
    });

    const searchconsole = google.searchconsole({ version: "v1", auth });
    const endDate = body.endDate ?? new Date().toISOString().slice(0, 10);
    const startDate =
      body.startDate ??
      new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const res = await searchconsole.searchanalytics.query({
      siteUrl: body.siteUrl,
      requestBody: {
        startDate,
        endDate,
        dimensions: ["query"],
        rowLimit: 50,
      },
    });

    return NextResponse.json({
      ok: true,
      mode: "live_api",
      startDate,
      endDate,
      rows: res.data.rows ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "GSC query failed" },
      { status: 500 }
    );
  }
}
