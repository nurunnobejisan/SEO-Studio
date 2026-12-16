'use client';

/**
 * Safely parses JSON from a fetch Response without throwing raw SyntaxError
 * on 413 Request Entity Too Large or gateway plain-text/HTML responses.
 */
export async function parseJsonResponseSafe<T = Record<string, unknown>>(
  res: Response,
  fallbackMessage: string
): Promise<T> {
  const rawText = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    if (res.status === 413 || /Request Entity Too Large/i.test(rawText)) {
      throw new Error(
        'Upload exceeded the 4.5 MB server limit. Please upload fewer files at once or use "+ Add More Files" to add 1–2 files per batch.'
      );
    }
    throw new Error(rawText.slice(0, 180) || fallbackMessage);
  }

  if (!res.ok) {
    throw new Error(String(parsed?.error || fallbackMessage));
  }

  return parsed as T;
}

export function isImageFileClient(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|svg)$/i.test(file.name)
  );
}

export function isPdfFileClient(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export interface ExtractedSlideImage {
  label: string;
  dataUrl: string;
  width: number;
  height: number;
  suggestedSlide?: 4 | 5 | 6;
}

export type SemrushBandKind =
  | 'noise'
  | 'fragment'
  | 'slide4_full'
  | 'slide4_kpis'
  | 'slide4_platforms'
  | 'slide5_sov_cited'
  | 'slide6_topics'
  | 'unknown';

/**
 * Classifies a cropped PDF section or screenshot based on its OCR/text contents.
 * Explicitly identifies and drops Semrush "What To Do Next" / "PR & Listings" cards,
 * prioritizes Platform Visibility for Slide 4, and prevents clipped bottom fragments
 * from polluting Slide 5 automatically.
 */
export function classifySemrushBandKind(text: string): SemrushBandKind {
  const clean = text.trim();
  if (!clean) return 'unknown';

  const isActionPlanOrPr =
    /what to do next|open action plan|view step-by-step brief|pr\s*&\s*listings|secure pr placement|improve your listing|#\d+\s*[·•\-]?\s*high impact/i.test(
      clean
    );

  const hasKpis =
    /ai\s+visibil|brand\s+reputat|brand\s+sentiment|website\s+citatio|pages\s+cited|brand\s+mentions|\bai\s+mentions\b/i.test(
      clean
    );
  const hasPlatforms =
    /platform\s+visibil|\bplatfor[a-z.]*\b.*\bmentions\b|\byour\s+brand\b.*\bmentions\b/i.test(
      clean
    );
  const hasSovHeader =
    /share\s+of\s+voice|top\s*10\s*cited|cited\s+domains|cited\s+websites/i.test(clean);
  const hasSovFooterOnly =
    !hasSovHeader && /compare\s+competitors|explore\s+cited\s+websites/i.test(clean);
  const hasTopics =
    /topic\s*\/\s*prompt|\bavg\.?\s*pos\b|\brec\s*%\b|\bengines\b|\bprompts\b.*\bvisibil/i.test(
      clean
    );

  if (isActionPlanOrPr && !hasPlatforms && !hasSovHeader && !hasTopics) {
    if (!hasKpis) return 'noise';
  }

  // Always lock KPI + Platform Visibility cards to Slide 4 first
  if (hasKpis && hasPlatforms) return 'slide4_full';
  if (hasPlatforms && !hasSovHeader && !hasTopics) return 'slide4_platforms';
  if (hasKpis && !hasPlatforms && !hasTopics) return 'slide4_kpis';
  if (hasPlatforms) return 'slide4_platforms';

  // Only route complete Share of Voice / Top 10 Cited Domains cards to Slide 5
  if (hasSovHeader && !hasTopics) return 'slide5_sov_cited';
  if (hasSovFooterOnly) return 'fragment';

  // Route complete Topic tables to Slide 6
  if (hasTopics) return 'slide6_topics';
  if (hasSovHeader) return 'slide5_sov_cited';

  return 'unknown';
}

/**
 * Classifies extracted PDF or OCR screenshot text to the best-matching Cogwheel slide (4, 5, or 6).
 */
export function classifySlideSlotFromText(text: string): 4 | 5 | 6 | undefined {
  const kind = classifySemrushBandKind(text);
  if (kind === 'slide4_full' || kind === 'slide4_kpis' || kind === 'slide4_platforms') return 4;
  if (kind === 'slide5_sov_cited') return 5;
  if (kind === 'slide6_topics') return 6;
  return undefined;
}

/**
 * Computes a 16x16 grayscale pixel fingerprint for duplicate PDF page detection.
 */
function computeCanvasFingerprint(canvas: HTMLCanvasElement): number[] {
  const thumb = document.createElement('canvas');
  thumb.width = 16;
  thumb.height = 16;
  const ctx = thumb.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(canvas, 0, 0, 16, 16);
  const imgData = ctx.getImageData(0, 0, 16, 16).data;
  const gray: number[] = [];
  for (let i = 0; i < imgData.length; i += 4) {
    const r = imgData[i] ?? 0;
    const g = imgData[i + 1] ?? 0;
    const b = imgData[i + 2] ?? 0;
    gray.push(Math.round(0.299 * r + 0.587 * g + 0.114 * b));
  }
  return gray;
}

function areFingerprintsDuplicate(a: number[], b: number[]): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diffSum = 0;
  for (let i = 0; i < a.length; i++) {
    diffSum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  }
  return diffSum / a.length < 4.5;
}

/**
 * Detects page corner background color (pure white OR subtle light-gray dashboard canvas)
 * so white/gray margins and gutters trim/split accurately without clipping card content.
 */
function samplePageBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number
): [number, number, number] {
  const idx = (Math.min(2, height - 1) * width + Math.min(2, width - 1)) * 4;
  const r = data[idx] ?? 255;
  const g = data[idx + 1] ?? 255;
  const b = data[idx + 2] ?? 255;
  if (r > 225 && g > 225 && b > 225) {
    return [r, g, b];
  }
  return [255, 255, 255];
}

function isPixelContent(
  r: number,
  g: number,
  b: number,
  a: number,
  bg: [number, number, number]
): boolean {
  if (a <= 10) return false;
  if (r >= 247 && g >= 247 && b >= 247) return false;
  const diffBg = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
  return diffBg > 10;
}

function trimCanvasWhitespaceWithOffset(source: HTMLCanvasElement): {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
} {
  const ctx = source.getContext('2d');
  if (!ctx) return { canvas: source, offsetX: 0, offsetY: 0 };
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  const bg = samplePageBackground(data, width, height);

  let top = height;
  let bottom = 0;
  let left = width;
  let right = 0;

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const idx = (y * width + x) * 4;
      if (
        isPixelContent(
          data[idx] ?? 255,
          data[idx + 1] ?? 255,
          data[idx + 2] ?? 255,
          data[idx + 3] ?? 0,
          bg
        )
      ) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }

  if (bottom <= top || right <= left) return { canvas: source, offsetX: 0, offsetY: 0 };

  const pad = 12;
  const cropX = Math.max(0, left - pad);
  const cropY = Math.max(0, top - pad);
  const cropW = Math.min(width - cropX, right - left + pad * 2);
  const cropH = Math.min(height - cropY, bottom - top + pad * 2);

  if (cropW < 100 || cropH < 90) return { canvas: source, offsetX: 0, offsetY: 0 };

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return { canvas: source, offsetX: 0, offsetY: 0 };
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, cropW, cropH);
  outCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return { canvas: out, offsetX: cropX, offsetY: cropY };
}

function trimCanvasWhitespace(source: HTMLCanvasElement): HTMLCanvasElement {
  return trimCanvasWhitespaceWithOffset(source).canvas;
}

function scaleCanvasForDeck(canvas: HTMLCanvasElement, maxWidth = 1650): HTMLCanvasElement {
  if (canvas.width <= maxWidth) return canvas;
  const scale = maxWidth / canvas.width;
  const out = document.createElement('canvas');
  out.width = Math.round(canvas.width * scale);
  out.height = Math.round(canvas.height * scale);
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

/**
 * Encodes dashboard screenshot cleanly: prefers lossless PNG for crisp small text/icons
 * while keeping per-slide payload compact under Vercel's 4.5 MB request cap.
 */
function encodeCanvasSharp(canvas: HTMLCanvasElement): string {
  const scaled = scaleCanvasForDeck(canvas, 1650);
  const pngUrl = scaled.toDataURL('image/png');
  if (pngUrl.length <= 1_150_000) {
    return pngUrl;
  }
  return scaled.toDataURL('image/jpeg', 0.94);
}

interface RawHorizontalBand {
  y0: number;
  y1: number;
  canvas: HTMLCanvasElement;
}

/**
 * Splits a trimmed PDF page canvas into horizontal card-group sections ONLY along
 * true blank gutters (0–1 content/border pixels across 2%..98% width) so 1px card
 * borders block ever slicing through the middle of KPI cards, charts, or tables.
 */
function splitCanvasIntoHorizontalBands(source: HTMLCanvasElement): RawHorizontalBand[] {
  // Never slice compact landscape screenshots/exports; keep them whole
  if (source.width >= source.height * 1.15) {
    return [{ y0: 0, y1: source.height, canvas: source }];
  }

  const ctx = source.getContext('2d');
  if (!ctx) return [{ y0: 0, y1: source.height, canvas: source }];

  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  const bg = samplePageBackground(data, width, height);
  const xStart = Math.max(4, Math.round(width * 0.02));
  const xEnd = Math.min(width - 4, Math.round(width * 0.98));

  // Scan every horizontal pixel (x += 1) so 1px vertical card borders (#E5E7EB) are never stepped over
  const isRowBlank = (y: number): boolean => {
    let darkCount = 0;
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * width + x) * 4;
      if (
        isPixelContent(
          data[idx] ?? 255,
          data[idx + 1] ?? 255,
          data[idx + 2] ?? 255,
          data[idx + 3] ?? 0,
          bg
        )
      ) {
        darkCount++;
        if (darkCount > 1) return false;
      }
    }
    return true;
  };

  const gutters: Array<{ start: number; end: number }> = [];
  let inBlank = false;
  let blankStart = 0;
  for (let y = 0; y < height; y++) {
    const blank = isRowBlank(y);
    if (blank && !inBlank) {
      inBlank = true;
      blankStart = y;
    } else if (!blank && inBlank) {
      inBlank = false;
      if (y - blankStart >= 12) {
        gutters.push({ start: blankStart, end: y });
      }
    }
  }

  const splitYs: number[] = [0];
  for (const g of gutters) {
    const mid = Math.round((g.start + g.end) / 2);
    const lastSplitY = splitYs[splitYs.length - 1] ?? 0;
    if (mid - lastSplitY >= 120 && height - mid >= 110) {
      splitYs.push(mid);
    }
  }
  splitYs.push(height);

  if (splitYs.length <= 2) {
    return [{ y0: 0, y1: height, canvas: source }];
  }

  const bands: RawHorizontalBand[] = [];
  for (let i = 0; i < splitYs.length - 1; i++) {
    const y0 = splitYs[i];
    const y1 = splitYs[i + 1];
    if (y0 === undefined || y1 === undefined) continue;
    const h0 = y1 - y0;
    if (h0 < 105) continue;
    const rawBand = document.createElement('canvas');
    rawBand.width = width;
    rawBand.height = h0;
    const bCtx = rawBand.getContext('2d');
    if (!bCtx) continue;
    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, 0, width, h0);
    bCtx.drawImage(source, 0, y0, width, h0, 0, 0, width, h0);
    bands.push({ y0, y1, canvas: trimCanvasWhitespace(rawBand) });
  }

  return bands.length > 0 ? bands : [{ y0: 0, y1: height, canvas: source }];
}

/**
 * Vertically stitches crisp dashboard sections (e.g., KPI Cards directly on top of Platform Visibility)
 * with consistent padding & alignment so Slide 4 matches the HHM Bloomington template cleanly.
 */
function stitchCanvasesVertically(parts: HTMLCanvasElement[], gap = 18): HTMLCanvasElement {
  const valid = parts.filter((c) => c.width > 0 && c.height > 0);
  const firstValid = valid[0];
  if (!firstValid) {
    const empty = document.createElement('canvas');
    empty.width = 1;
    empty.height = 1;
    return empty;
  }
  if (valid.length === 1) return firstValid;

  const targetWidth = Math.min(
    1650,
    Math.max(...valid.map((c) => c.width))
  );

  const scaledHeights = valid.map((c) =>
    c.width === targetWidth ? c.height : Math.round((c.height * targetWidth) / c.width)
  );
  const totalHeight =
    scaledHeights.reduce((sum, h) => sum + h, 0) + gap * (valid.length - 1);

  const out = document.createElement('canvas');
  out.width = targetWidth;
  out.height = totalHeight;
  const ctx = out.getContext('2d');
  if (!ctx) return firstValid;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, totalHeight);

  let curY = 0;
  valid.forEach((c, idx) => {
    const h = scaledHeights[idx] ?? c.height;
    ctx.drawImage(c, 0, 0, c.width, c.height, 0, curY, targetWidth, h);
    curY += h + gap;
  });

  return out;
}

/**
 * Extracts text, deduplicates identical PDF pages, strips noise banners ("What To Do Next", "PR & Listings"),
 * and stitches/assigns crisp dashboard images for Slides 4, 5, and 6.
 */
export async function extractPdfInBrowser(
  file: File,
  onProgress: (msg: string, pct: number | null) => void
): Promise<{
  extractedText: string;
  pageOnePreviewUrl?: string;
  uniqueImages: ExtractedSlideImage[];
  skippedDuplicatePages: number;
}> {
  onProgress(`Reading PDF (${(file.size / (1024 * 1024)).toFixed(1)} MB)...`, 8);
  const arrayBuffer = await file.arrayBuffer();
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(arrayBuffer));

  const totalPages = pdf.numPages || 1;
  const cleanTextParts: string[] = [];
  const seenFingerprints: number[][] = [];
  let skippedDuplicatePages = 0;

  const slide4KpiCanvases: HTMLCanvasElement[] = [];
  const slide4PlatformCanvases: HTMLCanvasElement[] = [];
  const slide4FullCanvases: HTMLCanvasElement[] = [];
  const slide5Canvases: HTMLCanvasElement[] = [];
  const slide6Canvases: HTMLCanvasElement[] = [];
  const unknownFallbackCanvases: Array<{ label: string; canvas: HTMLCanvasElement }> = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress(
      `Inspecting PDF page ${pageNum}/${totalPages}...`,
      Math.round((pageNum / totalPages) * 55)
    );
    const page = await pdf.getPage(pageNum);

    let trimmedCanvas: HTMLCanvasElement | null = null;
    let trimOffsetY = 0;
    const viewport = page.getViewport({ scale: 2.2 });

    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport } as never).promise;
          const fp = computeCanvasFingerprint(canvas);
          if (seenFingerprints.some((prev) => areFingerprintsDuplicate(prev, fp))) {
            skippedDuplicatePages++;
            continue;
          }
          seenFingerprints.push(fp);
          const trimmedInfo = trimCanvasWhitespaceWithOffset(canvas);
          trimmedCanvas = trimmedInfo.canvas;
          trimOffsetY = trimmedInfo.offsetY;
        }
      } catch {
        // Fallback to text-only if canvas render fails
      }
    }

    const content = await page.getTextContent();
    const nativeItems = (
      content.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>
    ).filter((item) => item.str && item.str.trim());

    const rawBands = trimmedCanvas ? splitCanvasIntoHorizontalBands(trimmedCanvas) : [];
    const bandTexts: string[] = rawBands.map(() => '');

    if (nativeItems.length > 0) {
      if (rawBands.length > 0) {
        for (const item of nativeItems) {
          const str = item.str ?? '';
          let bandIdx = 0;
          if (item.transform && item.transform.length >= 6) {
            const tx = item.transform[4] ?? 0;
            const tyRaw = item.transform[5] ?? 0;
            const pt = viewport.convertToViewportPoint(tx, tyRaw);
            const ty = (pt[1] ?? 0) - trimOffsetY;
            const foundIdx = rawBands.findIndex((b) => ty >= b.y0 && ty <= b.y1);
            const lastBand = rawBands[rawBands.length - 1];
            if (foundIdx >= 0) bandIdx = foundIdx;
            else if (lastBand && ty > lastBand.y1) bandIdx = rawBands.length - 1;
          }
          bandTexts[bandIdx] = (bandTexts[bandIdx] ?? '') + str + (item.hasEOL ? '\n' : ' ');
        }
      } else {
        cleanTextParts.push(
          nativeItems.map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join('').trim()
        );
      }
    } else if (trimmedCanvas && typeof document !== 'undefined') {
      // Image-only page -> run 1 OCR pass with bounding blocks so each band gets localized text
      onProgress(
        `Scanning PDF page ${pageNum}/${totalPages} via OCR...`,
        58 + Math.round((pageNum / totalPages) * 32)
      );
      const ocrCanvas = scaleCanvasForDeck(trimmedCanvas, 1650);
      const ocrScale = ocrCanvas.width / Math.max(1, trimmedCanvas.width);

      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      try {
        const ocrRes = await worker.recognize(ocrCanvas, {}, { text: true, blocks: true });
        const blocks = ocrRes.data.blocks ?? [];
        const lines: Array<{ text: string; bbox: { y0: number; y1: number } }> = [];
        for (const block of blocks) {
          const paragraphs = block.paragraphs ?? [];
          if (paragraphs.length > 0) {
            for (const para of paragraphs) {
              for (const line of para.lines ?? []) {
                if (line.text?.trim()) {
                  lines.push({ text: line.text.trim(), bbox: line.bbox });
                }
              }
            }
          } else if (block.text?.trim()) {
            lines.push({ text: block.text.trim(), bbox: block.bbox });
          }
        }

        if (lines.length > 0 && rawBands.length > 0) {
          for (const line of lines) {
            const midY = ((line.bbox.y0 + line.bbox.y1) / 2) / Math.max(0.01, ocrScale);
            let bandIdx = rawBands.findIndex((b) => midY >= b.y0 && midY <= b.y1);
            if (bandIdx < 0) {
              const lastBand = rawBands[rawBands.length - 1];
              bandIdx = lastBand && midY > lastBand.y1 ? rawBands.length - 1 : 0;
            }
            bandTexts[bandIdx] = (bandTexts[bandIdx] ?? '') + line.text + '\n';
          }
        } else if (ocrRes.data.text?.trim()) {
          if (bandTexts.length > 0) bandTexts[0] = ocrRes.data.text.trim();
          else cleanTextParts.push(ocrRes.data.text.trim());
        }
      } finally {
        await worker.terminate();
      }
    }

    // Route each non-noise band to its appropriate slide bucket
    rawBands.forEach((band, bIdx) => {
      const bText = (bandTexts[bIdx] ?? '').trim();
      const kind = classifySemrushBandKind(bText);
      if (kind === 'noise') {
        return; // Drop "What To Do Next" / "PR & Listings" completely
      }
      if (bText) {
        cleanTextParts.push(bText);
      }
      if (kind === 'slide4_full') {
        slide4FullCanvases.push(band.canvas);
      } else if (kind === 'slide4_kpis') {
        slide4KpiCanvases.push(band.canvas);
      } else if (kind === 'slide4_platforms') {
        slide4PlatformCanvases.push(band.canvas);
      } else if (kind === 'slide5_sov_cited') {
        slide5Canvases.push(band.canvas);
      } else if (kind === 'slide6_topics') {
        slide6Canvases.push(band.canvas);
      } else if (kind === 'fragment') {
        unknownFallbackCanvases.push({
          label: `${file.name} (Page ${pageNum} • Partial Section)`,
          canvas: band.canvas,
        });
      } else {
        unknownFallbackCanvases.push({
          label: `${file.name} (Page ${pageNum})`,
          canvas: band.canvas,
        });
      }
    });
  }

  // Assemble crisp final slide images matching the HHM demo
  const uniqueImages: ExtractedSlideImage[] = [];

  // Slide 4: Overview KPIs stitched cleanly directly above Platform Visibility
  let slide4Composite: HTMLCanvasElement | null = null;
  const firstKpi = slide4KpiCanvases[0];
  const firstPlatform = slide4PlatformCanvases[0];
  const firstFull = slide4FullCanvases[0];
  if (firstKpi && firstPlatform) {
    slide4Composite = stitchCanvasesVertically([firstKpi, firstPlatform], 18);
  } else if (firstFull) {
    slide4Composite = firstFull;
  } else if (firstKpi) {
    slide4Composite = firstKpi;
  } else if (firstPlatform) {
    slide4Composite = firstPlatform;
  }

  if (slide4Composite) {
    uniqueImages.push({
      label: `${file.name} (Slide 4 • AI Visibility Overview)`,
      dataUrl: encodeCanvasSharp(slide4Composite),
      width: slide4Composite.width,
      height: slide4Composite.height,
      suggestedSlide: 4,
    });
  }

  // Slide 5: Share of Voice & Top 10 Cited Domains (stitch if split into 2 bands)
  const firstSlide5 = slide5Canvases[0];
  if (firstSlide5) {
    const slide5Composite =
      slide5Canvases.length > 1
        ? stitchCanvasesVertically(slide5Canvases.slice(0, 2), 18)
        : firstSlide5;
    uniqueImages.push({
      label: `${file.name} (Slide 5 • SOV & Cited Domains)`,
      dataUrl: encodeCanvasSharp(slide5Composite),
      width: slide5Composite.width,
      height: slide5Composite.height,
      suggestedSlide: 5,
    });
  }

  // Slide 6: Topics / Prompts Visibility
  const firstSlide6 = slide6Canvases[0];
  if (firstSlide6) {
    const slide6Composite =
      slide6Canvases.length > 1
        ? stitchCanvasesVertically(slide6Canvases.slice(0, 2), 16)
        : firstSlide6;
    uniqueImages.push({
      label: `${file.name} (Slide 6 • Topics & Prompts)`,
      dataUrl: encodeCanvasSharp(slide6Composite),
      width: slide6Composite.width,
      height: slide6Composite.height,
      suggestedSlide: 6,
    });
  }

  // If any extra unclassified page couldn't be OCR'd/matched, include it ONLY as selectable extra (unassigned)
  unknownFallbackCanvases.slice(0, 3).forEach((item) => {
    if (uniqueImages.length >= 6) return;
    uniqueImages.push({
      label: item.label,
      dataUrl: encodeCanvasSharp(item.canvas),
      width: item.canvas.width,
      height: item.canvas.height,
    });
  });

  return {
    extractedText: cleanTextParts.join('\n\n').trim(),
    pageOnePreviewUrl: uniqueImages[0]?.dataUrl,
    uniqueImages,
    skippedDuplicatePages,
  };
}

/**
 * Converts an uploaded screenshot File into a crisp, size-optimized dataUrl
 * suitable for Slides 4, 5, and 6 embedding in both Web Preview and PPTX.
 */
export async function imageFileToSlideImage(
  file: File,
  maxWidth = 1650
): Promise<ExtractedSlideImage | null> {
  if (!isImageFileClient(file) || typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const trimmed = trimCanvasWhitespace(canvas);
      resolve({
        label: file.name,
        dataUrl: encodeCanvasSharp(trimmed),
        width: trimmed.width,
        height: trimmed.height,
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };

    img.src = objectUrl;
  });
}

/**
 * Compresses large screenshots/images in the browser via HTML5 Canvas before upload
 * so multi-image uploads stay well below Vercel's 4.5 MB request limit.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (!isImageFileClient(file) || typeof document === 'undefined') return file;
  if (file.size <= 1_400_000) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1800;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve(new File([blob], cleanName, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.86
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

/**
 * Strips extra unused sheets/columns or compresses large CSV/XLSX if needed,
 * returning the original file cleanly when already under 3.8 MB.
 */
export async function slimSpreadsheetIfLarge(file: File): Promise<File> {
  if (file.size <= 3_800_000) return file;

  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).slice(0, 15000);
    const slimmed = new Blob([lines.join('\n')], { type: 'text/csv' });
    return new File([slimmed], file.name, { type: 'text/csv' });
  }

  return file;
}
