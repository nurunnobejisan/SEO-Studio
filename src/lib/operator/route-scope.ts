/**
 * Shared request-scoping helper for the v4 Operator API (WS1 PR 1d).
 * The property id comes from the query/body, but it is only accepted after the
 * signed-in principal is mapped through `client_members` to the owning tenant.
 */

import "server-only";
import type { NextRequest } from "next/server";
import type { OperatorSupabaseClient } from "../../../healing/supabase-adapters.ts";
import type { Principal } from "../../../platform/index.ts";
import { isAuthenticatedPrincipal, principalFromRequest } from "../platform/auth.ts";
import { resolveOperatorScope } from "./decision.ts";
import { operatorClient } from "./scope.ts";
import { createOperatorStateReader, type OperatorStateReader } from "./state.ts";

export interface OperatorRequestContext {
  principal: Principal;
  client: OperatorSupabaseClient;
  scope: { tenantId: string; propertyId: string };
  reader: OperatorStateReader;
}

export async function operatorRequestContext(
  req: NextRequest,
  propertyId: string,
): Promise<{ context: OperatorRequestContext } | { status: 401 | 404 }> {
  const principal = await principalFromRequest({ header: (name: string) => req.headers.get(name) });
  if (!isAuthenticatedPrincipal(principal)) return { status: 401 };
  if (!propertyId) return { status: 404 };

  const client = operatorClient();
  const scope = await resolveOperatorScope(client, principal, propertyId);
  if (!scope) return { status: 404 };
  return { context: { principal, client, scope, reader: await createOperatorStateReader({ client, ...scope }) } };
}

export function propertyIdFrom(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
