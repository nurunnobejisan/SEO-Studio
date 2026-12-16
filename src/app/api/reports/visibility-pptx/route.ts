import { NextResponse } from "next/server";
import PptxGenJS from "pptxgenjs";
import type { MergedKeywordRow } from "@/core/reports/semrush-merger";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      domain?: string;
      period?: string;
      rows?: MergedKeywordRow[];
    };
    const domain = body.domain || "Client Domain";
    const period = body.period || new Date().toISOString().slice(0, 7);
    const rows = Array.isArray(body.rows) ? body.rows : [];

    const top3 = rows.filter((r) => r.position <= 3).length;
    const top10 = rows.filter((r) => r.position <= 10).length;
    const top20 = rows.filter((r) => r.position <= 20).length;
    const avgPos =
      rows.length > 0
        ? (rows.reduce((sum, r) => sum + r.position, 0) / rows.length).toFixed(1)
        : "Not measured";

    const pptx = new PptxGenJS();

    const s1 = pptx.addSlide();
    s1.addText(`Monthly SEO Visibility Report — ${domain}`, {
      x: 0.6,
      y: 1.5,
      w: 8.8,
      h: 1,
      fontSize: 26,
      bold: true,
    });
    s1.addText(`Period: ${period} | Provenance: Measured from uploaded exports`, {
      x: 0.6,
      y: 2.6,
      w: 8.8,
      h: 0.6,
      fontSize: 13,
    });

    const s2 = pptx.addSlide();
    s2.addText("Executive KPI Summary (Measured)", { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 20, bold: true });
    s2.addText(
      `Total Keywords: ${rows.length}\nTop 3: ${top3}\nTop 10: ${top10}\nTop 20: ${top20}\nAverage Position: ${avgPos}`,
      { x: 0.6, y: 1.4, w: 8.8, h: 3, fontSize: 16 }
    );

    const s3 = pptx.addSlide();
    s3.addText("Top Ranked Keywords", { x: 0.6, y: 0.5, w: 8.8, h: 0.6, fontSize: 20, bold: true });
    s3.addText(
      rows
        .slice(0, 10)
        .map((r) => `#${r.position} — ${r.keyword} (${r.intent})`)
        .join("\n") || "No keywords uploaded.",
      { x: 0.6, y: 1.3, w: 8.8, h: 3.8, fontSize: 12 }
    );

    const buf = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${domain.replace(/[^a-z0-9.-]/gi, "_")}-visibility-${period}.pptx"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PPTX generation failed" },
      { status: 500 }
    );
  }
}
