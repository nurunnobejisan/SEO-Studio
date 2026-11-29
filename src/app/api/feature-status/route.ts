import { NextResponse } from "next/server";
import { evaluateAllFeatureStatuses } from "@/config/feature-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const features = await evaluateAllFeatureStatuses();
  const byId = Object.fromEntries(features.map((item) => [item.id, item]));

  return NextResponse.json(
    {
      features,
      byId,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
