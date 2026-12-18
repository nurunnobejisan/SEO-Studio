import PptxGenJS from "pptxgenjs";
import * as XLSX from "xlsx";

// ── 1. Pure TypeScript Zero-Dependency ZIP Writer (CRC32 + Store) ───────────

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipFileEntry {
  filename: string;
  data: Uint8Array | string;
}

export function buildZipArchive(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = entries.map((entry) => {
    const nameBytes = encoder.encode(entry.filename.replace(/^\/+/, ""));
    const dataBytes =
      typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const crc = crc32(dataBytes);
    return { nameBytes, dataBytes, crc, localHeaderOffset: 0 };
  });

  let localSize = 0;
  for (const item of prepared) {
    item.localHeaderOffset = localSize;
    localSize += 30 + item.nameBytes.length + item.dataBytes.length;
  }

  let centralSize = 0;
  for (const item of prepared) {
    centralSize += 46 + item.nameBytes.length;
  }

  const totalSize = localSize + centralSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let offset = 0;

  // Local file headers + payloads
  for (const item of prepared) {
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 flag
    view.setUint16(offset + 8, 0, true); // Store method (0)
    view.setUint16(offset + 10, 0, true); // Mod time
    view.setUint16(offset + 12, 0x5921, true); // Mod date
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.dataBytes.length, true);
    view.setUint32(offset + 22, item.dataBytes.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    out.set(item.dataBytes, offset);
    offset += item.dataBytes.length;
  }

  const centralStart = offset;

  // Central directory headers
  for (const item of prepared) {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 0, true);
    view.setUint16(offset + 14, 0x5921, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.dataBytes.length, true);
    view.setUint32(offset + 24, item.dataBytes.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, item.localHeaderOffset, true);
    offset += 46;

    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // End of Central Directory (EOCD)
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralStart, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}

// ── 2. Pure TypeScript OpenXML (.docx) Document Builder ─────────────────────

function escapeXml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface DocxSectionSpec {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: Array<Array<string | number>>;
  };
}

export interface DocxDocumentSpec {
  title: string;
  subtitle?: string;
  metadataLine?: string;
  sections: DocxSectionSpec[];
}

export function buildDocxDocument(spec: DocxDocumentSpec): Uint8Array {
  const mkParagraph = (text: string, opts?: { bold?: boolean; sizeHalfPt?: number; colorHex?: string }) => {
    const rPr = [
      opts?.bold ? "<w:b/>" : "",
      opts?.sizeHalfPt ? `<w:sz w:val="${opts.sizeHalfPt}"/>` : "",
      opts?.colorHex ? `<w:color w:val="${opts.colorHex}"/>` : "",
    ].join("");
    return `<w:p><w:pPr><w:spacing w:after="140"/></w:pPr><w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
  };

  const bodyParts: string[] = [
    mkParagraph(spec.title, { bold: true, sizeHalfPt: 36, colorHex: "0F172A" }),
  ];

  if (spec.subtitle) {
    bodyParts.push(mkParagraph(spec.subtitle, { sizeHalfPt: 22, colorHex: "475569" }));
  }
  if (spec.metadataLine) {
    bodyParts.push(mkParagraph(spec.metadataLine, { sizeHalfPt: 18, colorHex: "64748B" }));
  }

  for (const sec of spec.sections) {
    bodyParts.push(mkParagraph(sec.heading, { bold: true, sizeHalfPt: 26, colorHex: "1E293B" }));
    for (const p of sec.paragraphs ?? []) {
      bodyParts.push(mkParagraph(p, { sizeHalfPt: 21, colorHex: "0F172A" }));
    }
    for (const b of sec.bullets ?? []) {
      bodyParts.push(mkParagraph(`• ${b}`, { sizeHalfPt: 20, colorHex: "1E293B" }));
    }
    if (sec.table && sec.table.headers.length > 0) {
      const mkRow = (cells: Array<string | number>, isHeader: boolean) => {
        const tcXml = cells
          .map(
            (c) =>
              `<w:tc><w:tcPr>${isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : ""}</w:tcPr>${mkParagraph(
                String(c),
                { bold: isHeader, sizeHalfPt: 18, colorHex: "0F172A" }
              )}</w:tc>`
          )
          .join("");
        return `<w:tr>${tcXml}</w:tr>`;
      };

      const tblXml = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr>${mkRow(
        sec.table.headers,
        true
      )}${sec.table.rows.map((r) => mkRow(r, false)).join("")}</w:tbl>`;
      bodyParts.push(tblXml);
    }
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join("\n    ")}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZipArchive([
    { filename: "[Content_Types].xml", data: contentTypesXml },
    { filename: "_rels/.rels", data: relsXml },
    { filename: "word/document.xml", data: documentXml },
  ]);
}

// ── 3. Multi-Sheet OpenXML (.xlsx) Builder ──────────────────────────────────

export interface XlsxSheetSpec {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

export function buildXlsxWorkbook(sheets: XlsxSheetSpec[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    let baseName = (sheet.name || "Sheet").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
    let candidate = baseName;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${baseName.slice(0, 27)}_${suffix}`;
      suffix += 1;
    }
    usedNames.add(candidate.toLowerCase());

    const cleanRows = sheet.rows.map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return "";
        if (typeof cell === "number" && (!Number.isFinite(cell) || Number.isNaN(cell))) return "";
        return cell;
      })
    );

    const matrix = [sheet.headers, ...cleanRows];
    const ws = XLSX.utils.aoa_to_sheet(matrix);
    ws["!cols"] = sheet.headers.map((header, cIdx) => {
      let maxLen = header.length;
      for (let r = 0; r < Math.min(cleanRows.length, 60); r++) {
        const val = String(cleanRows[r]?.[cIdx] ?? "");
        if (val.length > maxLen) maxLen = val.length;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 12), 54) };
    });

    XLSX.utils.book_append_sheet(wb, ws, candidate);
  }

  const arr = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(arr);
}

// ── 4. Paginated Agency PowerPoint (.pptx) Builder ──────────────────────────

export interface PptxKpiCard {
  label: string;
  value: string;
  delta?: string;
}

export interface PptxSlideSpec {
  slideNumber: number;
  eyebrow: string;
  title: string;
  subtitle?: string;
  kpis?: PptxKpiCard[];
  bullets?: string[];
  tableHeaders?: string[];
  tableRows?: Array<Array<string | number>>;
  maxSafeRows?: number;
  computedRowHeightIn?: number;
  footerNote?: string;
}

export interface PptxDeckSpec {
  deckTitle: string;
  propertyName: string;
  cohortBadge: string;
  slides: PptxSlideSpec[];
}

export function calcDynamicSlideRowHeight(rowCount: number, maxCellChars: number): {
  rowHeightIn: number;
  fontSizePt: number;
} {
  const safeAvailableHeight = 3.45; // y=1.65 to y=5.10 within 5.625" 16:9 slide
  const totalRows = Math.max(rowCount + 1, 2); // +1 for header
  const baseHeight = safeAvailableHeight / totalRows;
  const lineWrapFactor = maxCellChars > 55 ? 0.92 : 1;
  const rowHeightIn = Math.max(0.26, Math.min(0.46, Number((baseHeight * lineWrapFactor).toFixed(2))));
  const fontSizePt = totalRows >= 9 || maxCellChars > 60 ? 8.5 : 9.5;
  return { rowHeightIn, fontSizePt };
}

export function paginateTableSlides(opts: {
  startSlideNumber: number;
  eyebrow: string;
  baseTitle: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  maxRowsPerSlide?: number;
  footerNote?: string;
}): PptxSlideSpec[] {
  const maxPerSlide = opts.maxRowsPerSlide ?? 8;
  if (opts.rows.length === 0) {
    return [
      {
        slideNumber: opts.startSlideNumber,
        eyebrow: opts.eyebrow,
        title: opts.baseTitle,
        subtitle: opts.subtitle,
        tableHeaders: opts.headers,
        tableRows: [opts.headers.map((_, i) => (i === 0 ? "N/A — Awaiting Export" : "—"))],
        maxSafeRows: maxPerSlide + 1,
        computedRowHeightIn: 0.36,
        footerNote: opts.footerNote,
      },
    ];
  }

  const chunks: Array<Array<Array<string | number>>> = [];
  for (let i = 0; i < opts.rows.length; i += maxPerSlide) {
    chunks.push(opts.rows.slice(i, i + maxPerSlide));
  }

  return chunks.map((chunk, idx) => {
    const maxChars = chunk.reduce(
      (acc, r) => Math.max(acc, ...r.map((c) => String(c).length)),
      0
    );
    const { rowHeightIn } = calcDynamicSlideRowHeight(chunk.length, maxChars);
    return {
      slideNumber: opts.startSlideNumber + idx,
      eyebrow: opts.eyebrow,
      title: chunks.length > 1 ? `${opts.baseTitle} (${idx + 1}/${chunks.length})` : opts.baseTitle,
      subtitle: opts.subtitle,
      tableHeaders: opts.headers,
      tableRows: chunk,
      maxSafeRows: maxPerSlide + 1,
      computedRowHeightIn: rowHeightIn,
      footerNote: opts.footerNote,
    };
  });
}

export async function buildPptxDeck(spec: PptxDeckSpec): Promise<Uint8Array> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_16x9";
  pptx.title = spec.deckTitle;
  pptx.author = "SEO & GEO Studio — Hospitality Automation";

  const INK = "0F172A";
  const MUTED = "64748B";
  const PANEL = "F8FAFC";
  const BORDER = "E2E8F0";
  const BRAND = "82AB12";
  const HEADER_BG = "0F172A";

  for (const s of spec.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };

    // Top accent bar
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.08,
      fill: { color: BRAND },
    });

    // Eyebrow & Cohort badge
    slide.addText(`${s.eyebrow.toUpperCase()}  ·  ${spec.cohortBadge}`, {
      x: 0.45,
      y: 0.24,
      w: 9.1,
      h: 0.24,
      fontSize: 8.5,
      bold: true,
      color: BRAND,
    });

    // Slide Title
    slide.addText(s.title, {
      x: 0.45,
      y: 0.48,
      w: 9.1,
      h: 0.42,
      fontSize: 18,
      bold: true,
      color: INK,
    });

    if (s.subtitle) {
      slide.addText(s.subtitle, {
        x: 0.45,
        y: 0.9,
        w: 9.1,
        h: 0.28,
        fontSize: 10,
        color: MUTED,
      });
    }

    let cursorY = s.subtitle ? 1.28 : 1.05;

    // KPI Cards
    if (s.kpis && s.kpis.length > 0) {
      const count = Math.min(s.kpis.length, 4);
      const gap = 0.18;
      const cardW = (9.1 - gap * (count - 1)) / count;
      s.kpis.slice(0, 4).forEach((kpi, idx) => {
        const x = 0.45 + idx * (cardW + gap);
        slide.addShape(pptx.ShapeType.rect, {
          x,
          y: cursorY,
          w: cardW,
          h: 0.92,
          fill: { color: PANEL },
          line: { color: BORDER, pt: 0.75 },
        });
        slide.addText(kpi.label, {
          x: x + 0.12,
          y: cursorY + 0.08,
          w: cardW - 0.24,
          h: 0.22,
          fontSize: 8.5,
          color: MUTED,
        });
        slide.addText(kpi.value, {
          x: x + 0.12,
          y: cursorY + 0.3,
          w: cardW - 0.24,
          h: 0.34,
          fontSize: 15,
          bold: true,
          color: INK,
        });
        if (kpi.delta) {
          slide.addText(kpi.delta, {
            x: x + 0.12,
            y: cursorY + 0.64,
            w: cardW - 0.24,
            h: 0.2,
            fontSize: 8,
            color: BRAND,
          });
        }
      });
      cursorY += 1.08;
    }

    // Table
    if (s.tableHeaders && s.tableHeaders.length > 0 && s.tableRows) {
      const maxChars = s.tableRows.reduce(
        (acc, r) => Math.max(acc, ...r.map((c) => String(c).length)),
        0
      );
      const { rowHeightIn, fontSizePt } = calcDynamicSlideRowHeight(s.tableRows.length, maxChars);

      const headerRow: PptxGenJS.TableRow = s.tableHeaders.map((h) => ({
        text: h,
        options: {
          bold: true,
          color: "FFFFFF",
          fill: { color: HEADER_BG },
          fontSize: fontSizePt,
        },
      }));

      const dataRows: PptxGenJS.TableRow[] = s.tableRows.map((row, rIdx) =>
        row.map((cell) => ({
          text: String(cell),
          options: {
            color: INK,
            fill: { color: rIdx % 2 === 0 ? "FFFFFF" : PANEL },
            fontSize: fontSizePt,
          },
        }))
      );

      slide.addTable([headerRow, ...dataRows], {
        x: 0.45,
        y: cursorY,
        w: 9.1,
        rowH: s.computedRowHeightIn ?? rowHeightIn,
        border: { type: "solid", color: BORDER, pt: 0.5 },
        valign: "middle",
        margin: 0.05,
      });
      cursorY += (s.tableRows.length + 1) * (s.computedRowHeightIn ?? rowHeightIn) + 0.12;
    }

    // Bullets
    if (s.bullets && s.bullets.length > 0 && cursorY < 5.05) {
      const remainingH = Math.max(0.6, 5.15 - cursorY);
      slide.addText(
        s.bullets.map((b) => `•  ${b}`).join("\n"),
        {
          x: 0.45,
          y: cursorY,
          w: 9.1,
          h: remainingH,
          fontSize: 10.5,
          color: INK,
          valign: "top",
          lineSpacingMultiple: 1.25,
        }
      );
    }

    // Footer
    slide.addText(
      `${spec.propertyName}  ·  ${s.footerNote ?? "Zero Silent Fabrication — Verified Hospitality Provenance"}  ·  Slide ${s.slideNumber} of ${spec.slides.length}`,
      {
        x: 0.45,
        y: 5.28,
        w: 9.1,
        h: 0.22,
        fontSize: 7.5,
        color: MUTED,
      }
    );
  }

  const out = await pptx.write({ outputType: "uint8array" });
  return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
}

// ── 5. Browser Download Helper & Optional Local Ollama Bridge ───────────────

export function triggerBinaryDownload(
  filename: string,
  bytes: Uint8Array,
  mimeType = "application/octet-stream"
): void {
  if (typeof window === "undefined") return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function queryOptionalLocalOllama(
  prompt: string,
  deterministicFallback: string,
  model = "qwen3.5:9b"
): Promise<{ text: string; source: "ollama-local" | "deterministic-rule" }> {
  if (typeof window === "undefined") {
    return { text: deterministicFallback, source: "deterministic-rule" };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { text: deterministicFallback, source: "deterministic-rule" };
    }
    const json = (await res.json()) as { response?: string };
    const text = json.response?.trim();
    if (!text) {
      return { text: deterministicFallback, source: "deterministic-rule" };
    }
    return { text, source: "ollama-local" };
  } catch {
    return { text: deterministicFallback, source: "deterministic-rule" };
  } finally {
    window.clearTimeout(timer);
  }
}
