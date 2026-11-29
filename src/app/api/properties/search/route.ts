import { NextResponse, type NextRequest } from "next/server";
import trainedPropertiesData from "@/data/trained-properties.json";
import { cleanTrainedProperties } from "@/data/property-hygiene";
import { rosterSchema } from "@/lib/roster-schema";
import { requireOperator } from "@/lib/security/operator";

export interface PropertySummary {
  id: string;
  name: string;
  brand: string;
  city: string;
  state: string;
  url: string;
  category?: string;
  propertyType?: string;
  slidesUrl?: string;
  backlinkSlidesUrl?: string;
}

// Validate the roster where it is served, so a malformed row fails loudly
// instead of being silently searched with missing fields. The defensive
// hygiene filter protects the picker if a template row ever slips back in,
// and the server-generated id keeps same-name properties distinguishable
// without shipping the roster to the client.
const PROPERTIES: PropertySummary[] = cleanTrainedProperties(
  rosterSchema.parse(trainedPropertiesData),
).map((property, index) => ({ ...property, id: String(index) }));

/**
 * Searches trained client properties server-side so client bundles never
 * serialize the full 300+ property dataset into HTML.
 */
export async function GET(req: NextRequest) {
  // Defence in depth: middleware also gates /api/properties, but the route must
  // refuse direct callers too. Nothing in the roster is public.
  const auth = await requireOperator(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message, code: auth.code }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") ?? "").trim().toLowerCase();
  if (query.length < 2) {
    return NextResponse.json({ total: 0, matches: [] });
  }
  const limitParam = Number(searchParams.get("limit") ?? "20");
  const limit = Number.isFinite(limitParam) ? Math.min(20, Math.max(1, limitParam)) : 20;

  const matches = PROPERTIES.filter(
    (p) =>
      p.name.toLowerCase().includes(query) ||
      p.brand.toLowerCase().includes(query) ||
      p.city.toLowerCase().includes(query) ||
      p.state.toLowerCase().includes(query) ||
      (p.category ?? "").toLowerCase().includes(query)
  );

  return NextResponse.json({
    total: PROPERTIES.length,
    matches: matches.slice(0, limit).map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      city: p.city,
      state: p.state,
      url: p.url,
      category: p.category ?? "",
      propertyType: p.propertyType ?? "",
      slidesUrl: p.slidesUrl ?? "",
      backlinkSlidesUrl: p.backlinkSlidesUrl ?? "",
    })),
  });
}
