import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateLlmsTxt, inspectLlmsTxtAndRobots } from "../../../../../services/llms-txt";

const GenerateSchema = z.object({
  siteName: z.string().min(1),
  summary: z.string().min(1),
  pages: z.array(
    z.object({
      title: z.string().min(1),
      url: z.string().url(),
      description: z.string().optional(),
    })
  ),
  entities: z.array(z.string()).optional(),
});

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "Missing ?url= query parameter" }, { status: 400 });
  }
  try {
    const result = await inspectLlmsTxtAndRobots(url);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect llms.txt" },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = GenerateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const markdown = generateLlmsTxt(parsed.data);
    return NextResponse.json({ markdown, provenance: "measured" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Generation failed" },
      { status: 500 }
    );
  }
}
