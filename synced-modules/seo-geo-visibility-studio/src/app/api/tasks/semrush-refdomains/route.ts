import { NextRequest, NextResponse } from 'next/server';
import { LastSeenFallbackModeSchema, ReportingWindowSchema } from '@/lib/schemas';
import { runSemrushRefDomainsTask } from '@/tasks/semrush-refdomains';
import { LastSeenFallbackMode, ReportingWindow } from '@/tasks/semrush-refdomains/transformer';

export const runtime = 'nodejs';

function parseOptionalInt(val: FormDataEntryValue | null): number | null {
  if (val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  const n = Number(s);
  // Baseline backlink/ref-domain counts cannot be negative.
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseFallbackMode(val: FormDataEntryValue | null): LastSeenFallbackMode {
  const parsed = LastSeenFallbackModeSchema.safeParse(String(val ?? '').trim());
  return parsed.success ? parsed.data : 'when-empty';
}

function parseReportingWindow(formData: FormData): ReportingWindow {
  const rawJson = formData.get('reportingWindow');
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = ReportingWindowSchema.safeParse(JSON.parse(rawJson));
      if (parsed.success) return parsed.data;
    } catch {
      // Fall back to discrete fields below
    }
  }
  const mode = String(formData.get('reportingMode') ?? 'auto').trim();
  const startDate = String(formData.get('reportingStartDate') ?? '').trim() || undefined;
  const endDate = String(formData.get('reportingEndDate') ?? '').trim() || undefined;
  const parsed = ReportingWindowSchema.safeParse({ mode, startDate, endDate });
  return parsed.success ? parsed.data : { mode: 'auto' };
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const propertyName = String(formData.get('propertyName') ?? '').trim();
    const file = formData.get('file');
    const startBacklinks = parseOptionalInt(formData.get('startBacklinks'));
    const startRefDomains = parseOptionalInt(formData.get('startRefDomains'));
    const lastSeenFallback = parseFallbackMode(formData.get('lastSeenFallback'));
    const reportingWindow = parseReportingWindow(formData);

    if (!propertyName) {
      return NextResponse.json(
        { error: 'Please select a property in the sidebar before uploading a Referring Domains file.' },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const result = await runSemrushRefDomainsTask({
      propertyName,
      fileBuffer: Buffer.from(arrayBuffer),
      originalFilename: file.name,
      baseline: { startBacklinks, startRefDomains, lastSeenFallback, reportingWindow },
    });

    return NextResponse.json({
      outputFilename: result.outputFilename,
      summary: result.summary,
      warnings: result.warnings,
      fileBase64: result.xlsxBuffer.toString('base64'),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process Referring Domains file.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
