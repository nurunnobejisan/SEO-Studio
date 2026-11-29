import type { NextRequest } from "next/server";
import { handlePropertySearchGet } from "@/lib/properties-search";

export const dynamic = "force-dynamic";

/**
 * Tenant-isolated property search:
 * - Authenticated requests return ONLY the caller's authorized tenant rows.
 * - Unauthenticated requests receive fictional demo fixtures (zero client PII).
 */
export async function GET(req: NextRequest) {
  return handlePropertySearchGet(req);
}
