import { NextRequest, NextResponse } from 'next/server';
import { runSemrushPositionsTask } from '@/tasks/semrush-positions';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const propertyName = String(formData.get('propertyName') ?? '').trim();
    const file = formData.get('file');

    if (!propertyName) {
      return NextResponse.json(
        { error: 'Please select a property in the sidebar before uploading an Organic Positions file.' },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const result = await runSemrushPositionsTask({
      propertyName,
      fileBuffer: Buffer.from(arrayBuffer),
      originalFilename: file.name,
    });

    return NextResponse.json({
      outputFilename: result.outputFilename,
      summary: result.summary,
      warnings: result.warnings,
      fileBase64: result.xlsxBuffer.toString('base64'),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process Organic Positions file.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
