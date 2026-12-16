import { buildDeliverableFilename } from '../shared/filename';
import { parseSemrushPositions } from './parser';
import { PositionsTransformOutput, transformPositions } from './transformer';
import { writePositionsWorkbook } from './writer';

export interface RunPositionsTaskOptions {
  propertyName: string;
  fileBuffer: Buffer;
  originalFilename: string;
}

export interface RunPositionsTaskResult {
  outputFilename: string;
  xlsxBuffer: Buffer;
  summary: PositionsTransformOutput['slide2Summary'];
  warnings: string[];
}

export async function runSemrushPositionsTask(
  options: RunPositionsTaskOptions
): Promise<RunPositionsTaskResult> {
  if (!options.propertyName?.trim()) {
    throw new Error('Please select a property in the sidebar before uploading an Organic Positions file.');
  }

  const outputFilename = buildDeliverableFilename(options.propertyName, 'Organic Positions', 'xlsx');
  const { rows, warnings } = parseSemrushPositions(options.fileBuffer, options.originalFilename);
  const transformed = transformPositions(options.propertyName.trim(), rows);
  const xlsxBuffer = await writePositionsWorkbook(transformed);

  return {
    outputFilename,
    xlsxBuffer,
    summary: transformed.slide2Summary,
    warnings,
  };
}
