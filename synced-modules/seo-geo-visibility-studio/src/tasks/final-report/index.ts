import {
  buildFinalReportFilename,
  FinalSeoGeoPayload,
  generateFinalSeoGeoDeck,
} from './deckBuilder';

export interface RunFinalReportOptions {
  payload: FinalSeoGeoPayload;
}

export interface RunFinalReportResult {
  outputFilename: string;
  pptxBuffer: Buffer;
  payload: FinalSeoGeoPayload;
}

export async function runFinalReportTask(
  options: RunFinalReportOptions
): Promise<RunFinalReportResult> {
  if (!options.payload.propertyName?.trim()) {
    throw new Error('Property name is required to generate the Final SEO/GEO Analysis Report.');
  }

  const outputFilename = buildFinalReportFilename(options.payload.propertyName);
  const pptxBuffer = await generateFinalSeoGeoDeck(options.payload);

  return {
    outputFilename,
    pptxBuffer,
    payload: options.payload,
  };
}
