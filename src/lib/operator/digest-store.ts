/** Tenant-scoped digest preferences (WS1 PR 1d). */

import "server-only";
import {
  assertOperatorScope,
  type OperatorScope,
} from "../../../healing/supabase-adapters.ts";
import { normalizeRecipients, validRecipient, type DigestPreferences } from "./digest.ts";

export async function readDigestPreferences(scope: OperatorScope): Promise<DigestPreferences> {
  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;
  const { data, error } = await client
    .from("operator_digest_preferences")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("property_id", propertyId)
    .maybeSingle();
  if (error) throw new Error(`failed to read digest preferences: ${String(error)}`);
  return {
    enabled: data?.enabled === true,
    recipients: Array.isArray(data?.recipients) ? data!.recipients.map(String) : [],
  };
}

export async function writeDigestPreferences(
  scope: OperatorScope,
  input: { enabled?: boolean; recipients?: unknown },
): Promise<DigestPreferences> {
  const enabled = input.enabled === true;
  const recipients = normalizeRecipients(input.recipients);
  const invalid = recipients.find((recipient) => !validRecipient(recipient));
  if (invalid) throw new Error(`invalid recipient address: ${invalid}`);
  if (enabled && recipients.length === 0) {
    throw new Error("at least one recipient is required when the digest is enabled");
  }

  await assertOperatorScope(scope);
  const { client, tenantId, propertyId } = scope;
  const now = new Date().toISOString();
  const existing = await readDigestPreferences(scope);
  const values = { enabled, recipients, updated_at: now };
  const { error } = existing.enabled || existing.recipients.length > 0
    ? await client
        .from("operator_digest_preferences")
        .update(values)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
    : await client.from("operator_digest_preferences").insert({
        tenant_id: tenantId,
        property_id: propertyId,
        created_at: now,
        ...values,
      });
  if (error) throw new Error(`failed to save digest preferences: ${String(error)}`);
  return { enabled, recipients };
}
