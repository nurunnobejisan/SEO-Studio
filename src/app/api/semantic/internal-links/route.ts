import { NextResponse } from "next/server";
import {
  recommendSemanticInternalLinks,
  type PageVectorDoc,
} from "@/core/semantic/embeddings";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    pages?: PageVectorDoc[];
    minScore?: number;
  } | null;

  const pages = Array.isArray(body?.pages) ? body.pages.slice(0, 100) : [];
  if (pages.length < 2) {
    return NextResponse.json(
      { ok: false, error: "Provide at least 2 crawled pages to compute internal link recommendations." },
      { status: 400 }
    );
  }

  const recommendations = await recommendSemanticInternalLinks(
    pages,
    typeof body?.minScore === "number" ? body.minScore : 0.2
  );

  return NextResponse.json({
    ok: true,
    count: recommendations.length,
    recommendations,
  });
}
