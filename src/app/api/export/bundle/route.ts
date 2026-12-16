import { NextResponse } from "next/server";
import PptxGenJS from "pptxgenjs";

export const dynamic = "force-dynamic";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, file.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      domain?: string;
      url?: string;
      reportHtml?: string;
      cmsPatchPlan?: unknown;
      schemaJsonLd?: string;
      strategyCsv?: string;
    };
    const domain = (body.domain || "site").replace(/[^a-z0-9.-]/gi, "_");

    const pptx = new PptxGenJS();
    const slide1 = pptx.addSlide();
    slide1.addText(`SEO & GEO Executive Deck — ${domain}`, {
      x: 0.6,
      y: 1.5,
      w: 8.8,
      h: 1,
      fontSize: 26,
      bold: true,
    });
    slide1.addText(`Target: ${body.url || domain} | Provenance: Measured & Estimated`, {
      x: 0.6,
      y: 2.6,
      w: 8.8,
      h: 0.6,
      fontSize: 13,
    });
    const pptxArrayBuf = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;

    const zipBuf = createZipBuffer([
      {
        name: "01-audit-report.html",
        data: Buffer.from(body.reportHtml || `<h1>Audit Report — ${domain}</h1>`, "utf8"),
      },
      {
        name: "02-cms-patch-plan.json",
        data: Buffer.from(JSON.stringify(body.cmsPatchPlan ?? { domain, operations: [] }, null, 2), "utf8"),
      },
      {
        name: "03-schema-jsonld.json",
        data: Buffer.from(body.schemaJsonLd || "{}", "utf8"),
      },
      {
        name: "04-strategy-backlog.csv",
        data: Buffer.from(body.strategyCsv || "Issue,Severity,Fix\n", "utf8"),
      },
      {
        name: "05-executive-visibility-deck.pptx",
        data: Buffer.from(pptxArrayBuf),
      },
    ]);

    return new NextResponse(new Uint8Array(zipBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${domain}-seo-geo-deliverable.zip"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bundle export failed" },
      { status: 500 }
    );
  }
}
