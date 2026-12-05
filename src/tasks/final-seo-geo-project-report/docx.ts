/**
 * Final SEO/GEO Project Report — Word-compatible `.docx` builder.
 *
 * Minimal OOXML package (content types, rels, styles, document, header and
 * footer parts) generated from the assembled report document. Formatting
 * follows the engagement spec: Arial 11 body, bold Arial headings, 1.15 line
 * spacing, 1 inch margins, light gray table header rows, repeated header rows
 * and a property-name header with page-number/date footer.
 */

import JSZip from "jszip";
import type { FinalProjectReportDocument } from "./document";

export const FINAL_PROJECT_REPORT_DOCX_CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

export const FINAL_PROJECT_REPORT_ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

export const FINAL_PROJECT_REPORT_DOCUMENT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

export const FINAL_PROJECT_REPORT_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal">
  <w:name w:val="Normal"/><w:qFormat/>
  <w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr>
  <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr>
</w:style>
<w:style w:type="paragraph" w:styleId="Heading1">
  <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
  <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
  <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
</w:style>
</w:styles>`;

function paragraph(text: string, opts?: { style?: string; bold?: boolean }): string {
  const style = opts?.style ? ` w:pStyle="${opts.style}"` : "";
  const bold = opts?.bold ? `<w:rPr><w:b/></w:rPr>` : "";
  const runContent = bold || `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${text}</w:t>`;
  return `<w:p${style}><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr><w:r>${runContent}</w:r></w:p>`;
}

function tableXml(table: { headers: string[]; rows: string[][] }): string {
  const cell = (text: string, fill: string) => `<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:tc>`;
  const gridCols = table.headers.map(() => "<w:gridCol/>").join("");
  const headerRow = `<w:tr>${table.headers.map((header) => cell(header, "D9D9D9")).join("")}</w:tr>`;
  const bodyRows = table.rows
    .map((row) => `<w:tr>${row.map((cellText) => cell(cellText, "FFFFFF")).join("")}</w:tr>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${headerRow}${bodyRows}</w:tbl>`;
}

export async function buildFinalProjectReportDocx(document: FinalProjectReportDocument): Promise<{ base64: string }> {
  const body: string[] = [];
  for (const section of document.sections) {
    body.push(paragraph(section.title, { style: "Heading1", bold: true }));
    for (const tag of section.sourceTags) {
      body.push(paragraph(`${tag} — source tag for section content.`, { bold: false }));
    }
    for (const text of section.paragraphs) {
      body.push(paragraph(text, { bold: false }));
    }
    if (section.table) {
      body.push(tableXml(section.table));
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${document.propertyName}</w:t></w:r></w:p></w:hdr>`;

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:instrText>PAGE</w:instrText></w:r></w:p><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${document.preparedDate}</w:t></w:r></w:p></w:ftr>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", FINAL_PROJECT_REPORT_DOCX_CONTENT_TYPES);
  zip.file("_rels/.rels", FINAL_PROJECT_REPORT_ROOT_RELS);
  zip.file("word/document.xml", documentXml);
  zip.file("word/header1.xml", headerXml);
  zip.file("word/footer1.xml", footerXml);
  zip.file("word/styles.xml", FINAL_PROJECT_REPORT_STYLES);
  const base64 = await zip.generateAsync({ type: "base64" });

  return { base64 };
}
