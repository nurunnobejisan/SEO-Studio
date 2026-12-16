import { NextRequest, NextResponse } from 'next/server';
import { saveReportSnapshot, slugifyPropertyName } from '@/db/snapshots';
import { buildAttachmentContentDisposition } from '@/lib/downloadHeaders';
import { FinalSeoGeoPayloadSchema, formatZodError } from '@/lib/schemas';
import { runFinalReportTask } from '@/tasks/final-report';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const rawBody: unknown = await req.json();
    const parsed = FinalSeoGeoPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const result = await runFinalReportTask({ payload: parsed.data });

    // Persist report snapshot for MoM historical trend tracking (non-blocking on read-only FS)
    try {
      const reportDate =
        parsed.data.backlinks.reportingWindow?.endDate ||
        new Date().toISOString().slice(0, 10);
      await saveReportSnapshot({
        propertySlug: slugifyPropertyName(parsed.data.propertyName),
        reportDate,
        payload: parsed.data,
      });
    } catch {
      // Ignore persistence errors on ephemeral/read-only environments
    }

    return new NextResponse(new Uint8Array(result.pptxBuffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'Content-Disposition': buildAttachmentContentDisposition(result.outputFilename),
        'X-Output-Filename': result.outputFilename,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate PowerPoint deck.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
