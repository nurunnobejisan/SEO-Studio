import crypto from "node:crypto";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const sigHeader = req.headers.get("x-hub-signature-256") ?? "";
  const rawBody = await req.text();

  if (secret) {
    const expected = `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`;
    const a = Buffer.from(sigHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ ok: false, error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  const event = req.headers.get("x-github-event") ?? "unknown";
  return NextResponse.json({
    ok: true,
    verified: Boolean(secret),
    event,
    receivedAt: new Date().toISOString(),
  });
}
