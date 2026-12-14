import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runOllamaGeoProbe } from "../../../../../services/ollama-geo-probe";

const ProbeSchema = z.object({
  contentChunk: z.string().min(1),
  localInferenceConsent: z.boolean().default(false),
  model: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ProbeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid probe payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const result = await runOllamaGeoProbe(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Probe failed" },
      { status: 500 }
    );
  }
}
