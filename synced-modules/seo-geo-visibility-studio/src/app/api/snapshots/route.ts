import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getPropertyTrendSummary,
  saveReportSnapshot,
  slugifyPropertyName,
} from '@/db/snapshots';
import { FinalSeoGeoPayloadSchema, formatZodError } from '@/lib/schemas';

export const runtime = 'nodejs';

const SaveSnapshotRequestSchema = z.object({
  propertySlug: z.string().trim().min(1).optional(),
  reportDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'reportDate must be YYYY-MM-DD')
    .optional(),
  payload: FinalSeoGeoPayloadSchema,
});

export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get('slug')?.trim();
    if (!slug) {
      return NextResponse.json({ error: 'Missing required "slug" query parameter.' }, { status: 400 });
    }

    const { latestPayload, trends } = await getPropertyTrendSummary(slug);
    return NextResponse.json({
      propertySlug: slugifyPropertyName(slug),
      latestPayload,
      trends,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load snapshots.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const rawBody: unknown = await req.json();
    const parsed = SaveSnapshotRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const propertySlug =
      parsed.data.propertySlug || slugifyPropertyName(parsed.data.payload.propertyName);
    const reportDate = parsed.data.reportDate || new Date().toISOString().slice(0, 10);

    const saved = await saveReportSnapshot({
      propertySlug,
      reportDate,
      payload: parsed.data.payload,
    });
    const { trends } = await getPropertyTrendSummary(propertySlug);

    return NextResponse.json({
      snapshotId: saved.id,
      propertySlug: saved.propertySlug,
      reportDate: saved.reportDate,
      trends,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save snapshot.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
