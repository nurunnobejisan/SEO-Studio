import { buildDeliverableFilename } from '../shared/filename';
import {
  extractTextFromPdfBuffer,
  extractWithGeminiVision,
  MediaInputFile,
  mergeAiVisibilitySummaries,
} from './mediaExtractor';
import { parseAiVisibilityWorkbook, RawAiPromptRow } from './parser';
import { parseAiVisibilityText } from './textParser';
import { AiVisibilitySummary, transformAiVisibility } from './transformer';
import { writeAiVisibilityWorkbook } from './writer';

export interface RunAiVisibilityTaskOptions {
  propertyName: string;
  fileBuffer: Buffer;
  originalFilename: string;
  mimeType?: string;
  ocrText?: string;
  geminiApiKey?: string;
}

export interface RunAiVisibilityMultiOptions {
  propertyName: string;
  files: MediaInputFile[];
  geminiApiKey?: string;
}

export interface RunAiVisibilityTaskResult {
  outputFilename: string;
  xlsxBuffer: Buffer;
  summary: AiVisibilitySummary;
  warnings: string[];
  extractedTextPreview?: string;
}

function isSpreadsheetFile(filename: string, mimeType = ''): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('csv')
  );
}

function isPdfFile(filename: string, mimeType = ''): boolean {
  return filename.toLowerCase().endsWith('.pdf') || mimeType === 'application/pdf';
}

function isImageFile(filename: string, mimeType = ''): boolean {
  const lower = filename.toLowerCase();
  return (
    mimeType.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|svg)$/i.test(lower)
  );
}

export async function runAiVisibilityTask(
  options: RunAiVisibilityTaskOptions
): Promise<RunAiVisibilityTaskResult> {
  return runAiVisibilityMultiInputTask({
    propertyName: options.propertyName,
    files: [
      {
        buffer: options.fileBuffer,
        filename: options.originalFilename,
        mimeType: options.mimeType || 'application/octet-stream',
        ocrText: options.ocrText,
      },
    ],
    geminiApiKey: options.geminiApiKey,
  });
}

export async function runAiVisibilityMultiInputTask(
  options: RunAiVisibilityMultiOptions
): Promise<RunAiVisibilityTaskResult> {
  if (!options.propertyName?.trim()) {
    throw new Error('Please select a property in the sidebar before uploading an AI Visibility file.');
  }
  if (!options.files.length) {
    throw new Error('Please upload at least one AI Visibility file (.xlsx, .csv, .pdf, or image).');
  }

  const propertyName = options.propertyName.trim();
  const outputFilename = buildDeliverableFilename(propertyName, 'AI Visibility Metrics', 'xlsx');
  const warnings: string[] = [];
  const partials: Array<Partial<AiVisibilitySummary>> = [];
  const promptRows: RawAiPromptRow[] = [];
  const mediaFilesForVision: MediaInputFile[] = [];
  const textPreviews: string[] = [];

  // Deduplicate identical uploads (same filename + size) to avoid double-counting
  // when a PDF/image is accidentally uploaded twice.
  const seenFiles = new Set<string>();
  const files: MediaInputFile[] = [];
  for (const file of options.files) {
    const key = `${file.filename.toLowerCase()}::${file.buffer.length}`;
    if (seenFiles.has(key)) {
      warnings.push(`Skipped duplicate file "${file.filename}" (same name and size already uploaded).`);
      continue;
    }
    seenFiles.add(key);
    files.push(file);
  }

  for (const file of files) {
    if (isSpreadsheetFile(file.filename, file.mimeType)) {
      const parsed = parseAiVisibilityWorkbook(file.buffer, file.filename, propertyName);
      const summary = transformAiVisibility(propertyName, parsed);
      partials.push(summary);
      promptRows.push(...parsed.promptRows);
      warnings.push(...parsed.warnings);
      continue;
    }

    if (isPdfFile(file.filename, file.mimeType)) {
      mediaFilesForVision.push({ ...file, mimeType: 'application/pdf' });
      try {
        const pdfText = await extractTextFromPdfBuffer(file.buffer);
        if (pdfText.trim()) {
          textPreviews.push(pdfText.trim());
          const textParsed = parseAiVisibilityText(pdfText, propertyName);
          partials.push(textParsed.partial);
          warnings.push(...textParsed.warnings);
        } else {
          warnings.push(
            `PDF "${file.filename}" contains little or no selectable text (may be scanned). You can review or enter metrics directly in the preview panel.`
          );
        }
      } catch {
        warnings.push(`Could not extract selectable text from PDF "${file.filename}".`);
      }
      continue;
    }

    if (isImageFile(file.filename, file.mimeType)) {
      mediaFilesForVision.push(file);
      if (file.ocrText?.trim()) {
        textPreviews.push(file.ocrText.trim());
        const ocrParsed = parseAiVisibilityText(file.ocrText, propertyName);
        partials.push(ocrParsed.partial);
        warnings.push(...ocrParsed.warnings);
      } else {
        warnings.push(
          `Image "${file.filename}" was attached. Review or confirm metrics in the Side-by-Side Screenshot Inspector.`
        );
      }
      continue;
    }

    throw new Error(
      `Unsupported file format "${file.filename}". Upload .xlsx, .csv, .pdf, or an image (.png, .jpg, .webp, etc.).`
    );
  }

  const apiKey = options.geminiApiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (apiKey && mediaFilesForVision.length > 0) {
    const visionPartial = await extractWithGeminiVision(
      mediaFilesForVision,
      propertyName,
      apiKey
    );
    if (visionPartial) {
      partials.push(visionPartial);
    }
  }

  const summary = mergeAiVisibilitySummaries(propertyName, partials);
  const xlsxBuffer = await writeAiVisibilityWorkbook(summary, promptRows);

  return {
    outputFilename,
    xlsxBuffer,
    summary,
    warnings: Array.from(new Set(warnings)),
    extractedTextPreview: textPreviews.join('\n\n---\n\n').slice(0, 2000),
  };
}

export async function rebuildAiVisibilityWorkbookFromSummary(
  summary: AiVisibilitySummary
): Promise<RunAiVisibilityTaskResult> {
  if (!summary.propertyName?.trim()) {
    throw new Error('Property name is required.');
  }
  const outputFilename = buildDeliverableFilename(
    summary.propertyName.trim(),
    'AI Visibility Metrics',
    'xlsx'
  );
  const xlsxBuffer = await writeAiVisibilityWorkbook(summary, []);
  return {
    outputFilename,
    xlsxBuffer,
    summary,
    warnings: [],
  };
}

export async function runAiVisibilityFromExtractedText(options: {
  propertyName: string;
  extractedText: string;
  filename: string;
}): Promise<RunAiVisibilityTaskResult> {
  if (!options.propertyName?.trim()) {
    throw new Error('Please enter a property name before uploading an AI Visibility file.');
  }
  const propertyName = options.propertyName.trim();
  const outputFilename = buildDeliverableFilename(propertyName, 'AI Visibility Metrics', 'xlsx');
  const { partial, warnings } = parseAiVisibilityText(options.extractedText, propertyName);
  const summary = mergeAiVisibilitySummaries(propertyName, [partial]);
  const xlsxBuffer = await writeAiVisibilityWorkbook(summary, []);

  return {
    outputFilename,
    xlsxBuffer,
    summary,
    warnings: Array.from(new Set(warnings)),
    extractedTextPreview: options.extractedText.trim().slice(0, 2000),
  };
}
