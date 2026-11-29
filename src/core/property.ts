import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { storageDescriptor, type StorageDescriptor } from "@/core/storage";
import type { Client, Property, SitemapPage } from "@/lib/types";

export interface PropertyRecord extends Property {
  id: string;
  tenantId: string;
}

export interface ClientRecord extends Client {
  tenantId: string;
}

export function normalizeTenantId(tenantId?: string | null): string {
  const clean = (tenantId ?? "").trim();
  return clean || "default";
}

// In-memory fallback stores when Supabase is not connected, strictly partitioned by tenantId.
const memoryClients: Map<string, ClientRecord> = new Map();
const memoryProperties: Map<string, PropertyRecord> = new Map();

export function resetPropertyMemoryStoreForTests(): void {
  memoryClients.clear();
  memoryProperties.clear();
}

function getDb(dbOverride?: SupabaseClient): SupabaseClient | null {
  if (dbOverride) return dbOverride;
  return isSupabaseConfigured() ? getSupabase() : null;
}

function mapDbPropertyRow(d: Record<string, unknown>, fallbackTenantId: string): PropertyRecord {
  return {
    id: d.id as string,
    tenantId: typeof d.tenant_id === "string" && d.tenant_id.trim() ? d.tenant_id : fallbackTenantId,
    clientId: (d.client_id as string | null) ?? undefined,
    groupName: (d.group_name as string | null) ?? undefined,
    name: d.name as string,
    url: (d.url as string) ?? "",
    brand: (d.brand as string) ?? "",
    propertyType: (d.property_type as string) ?? "Hotel",
    market: (d.market as string) ?? "",
    address: (d.address as string) ?? "",
    city: (d.city as string) ?? "",
    state: (d.state as string) ?? "",
    country: (d.country as string) ?? "US",
    phone: (d.phone as string) ?? "",
    email: (d.email as string) ?? "",
    notes: (d.notes as string) ?? "",
    targetAudience: (d.target_audience as string[]) ?? [],
    amenities: (d.amenities as string[]) ?? [],
    diningInfo: (d.dining_info as string[]) ?? [],
    roomInfo: (d.room_info as string[]) ?? [],
    meetingEventInfo: (d.meeting_event_info as string[]) ?? [],
    sitemapUrls: (d.sitemap_urls as string[]) ?? [],
    brandGuidelines: (d.brand_guidelines as string) ?? "",
    allowedLocations: (d.allowed_locations as string[]) ?? [],
    excludedLocations: (d.excluded_locations as string[]) ?? [],
  };
}

/**
 * Where client/property records are actually kept right now.
 *
 * The maps above are per-instance: without Supabase, anything written there is
 * gone on the next deploy or restart. Any surface that lists these records
 * must show `label` rather than implying the data is durable.
 */
export function propertyStorageDescriptor(): StorageDescriptor {
  return storageDescriptor(isSupabaseConfigured());
}

/**
 * List agency clients scoped strictly to `tenantId`.
 */
export async function listClients(
  tenantId: string = "default",
  dbOverride?: SupabaseClient
): Promise<ClientRecord[]> {
  const scopedTenant = normalizeTenantId(tenantId);
  const db = getDb(dbOverride);
  if (!db) {
    return Array.from(memoryClients.values()).filter((c) => c.tenantId === scopedTenant);
  }
  const { data, error } = await db
    .from("clients")
    .select("*")
    .eq("tenant_id", scopedTenant)
    .order("name");
  if (error || !data) {
    return [];
  }
  return data.map((d) => ({
    id: d.id as string,
    tenantId: typeof d.tenant_id === "string" && d.tenant_id.trim() ? d.tenant_id : scopedTenant,
    name: d.name as string,
    contactEmail: (d.contact_email as string | undefined) ?? "",
    contactName: (d.contact_name as string | undefined) ?? "",
    industry: (d.industry as string | undefined) ?? "Hospitality",
    status: (d.status as Client["status"] | undefined) ?? "active",
    propertyCount: (d.property_count as number | undefined) ?? 0,
    createdAt: d.created_at as string | undefined,
    updatedAt: d.updated_at as string | undefined,
  }));
}

/**
 * Upserts a client organization scoped to `tenantId`.
 */
export async function upsertClient(
  client: Partial<Client> & { name: string },
  opts?: { tenantId?: string; db?: SupabaseClient }
): Promise<ClientRecord> {
  const scopedTenant = normalizeTenantId(opts?.tenantId ?? client.tenantId);
  const id = client.id ?? randomUUID();
  const record: ClientRecord = {
    id,
    tenantId: scopedTenant,
    name: client.name,
    contactEmail: client.contactEmail ?? "",
    contactName: client.contactName ?? "",
    industry: client.industry ?? "Hospitality",
    status: client.status ?? "active",
    propertyCount: client.propertyCount ?? 0,
    createdAt: client.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const db = getDb(opts?.db);
  if (!db) {
    // Enforce (tenantId, name) uniqueness in memory store as well.
    const existing = Array.from(memoryClients.values()).find(
      (c) => c.tenantId === scopedTenant && c.name === record.name
    );
    const persisted: ClientRecord = existing ? { ...record, id: existing.id } : record;
    memoryClients.set(persisted.id, persisted);
    return persisted;
  }

  const { data, error } = await db
    .from("clients")
    .upsert(
      {
        id,
        tenant_id: scopedTenant,
        name: record.name,
        contact_email: record.contactEmail,
        contact_name: record.contactName,
        industry: record.industry,
        status: record.status,
        updated_at: record.updatedAt,
      },
      { onConflict: "tenant_id,name" },
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed to upsert tenant client: ${error?.message ?? "no data"}`);
  }

  return {
    id: data.id as string,
    tenantId: typeof data.tenant_id === "string" && data.tenant_id.trim() ? data.tenant_id : scopedTenant,
    name: data.name as string,
    contactEmail: (data.contact_email as string | undefined) ?? "",
    contactName: (data.contact_name as string | undefined) ?? "",
    industry: (data.industry as string | undefined) ?? "Hospitality",
    status: (data.status as Client["status"] | undefined) ?? "active",
    createdAt: data.created_at as string | undefined,
    updatedAt: data.updated_at as string | undefined,
  };
}

/**
 * Upserts a property profile scoped strictly to `tenantId`, returning its UUID.
 */
export async function upsertPropertyProfile(
  property: Property,
  pages: SitemapPage[] = [],
  opts?: { tenantId?: string; db?: SupabaseClient }
): Promise<{ propertyId: string | null }> {
  const scopedTenant = normalizeTenantId(opts?.tenantId ?? property.tenantId);
  const id = property.id ?? randomUUID();
  const propertyRecord: PropertyRecord = {
    ...property,
    id,
    tenantId: scopedTenant,
    url: property.url ?? "",
    notes: property.notes ?? "",
  };

  const db = getDb(opts?.db);
  if (!db) {
    const existing = Array.from(memoryProperties.values()).find(
      (p) =>
        p.tenantId === scopedTenant &&
        p.name === propertyRecord.name &&
        p.city === propertyRecord.city &&
        p.state === propertyRecord.state
    );
    const persisted = existing ? { ...propertyRecord, id: existing.id } : propertyRecord;
    memoryProperties.set(persisted.id, persisted);
    return { propertyId: persisted.id };
  }

  const { data, error } = await db
    .from("properties")
    .upsert(
      {
        id,
        tenant_id: scopedTenant,
        client_id: property.clientId ?? null,
        group_name: property.groupName ?? "",
        name: property.name,
        url: property.url ?? "",
        brand: property.brand,
        property_type: property.propertyType ?? "Hotel",
        market: property.market ?? "",
        address: property.address ?? "",
        city: property.city,
        state: property.state,
        country: property.country ?? "US",
        phone: property.phone ?? "",
        email: property.email ?? "",
        notes: property.notes ?? "",
        target_audience: property.targetAudience ?? [],
        amenities: property.amenities ?? [],
        dining_info: property.diningInfo ?? [],
        room_info: property.roomInfo ?? [],
        meeting_event_info: property.meetingEventInfo ?? [],
        sitemap_urls: property.sitemapUrls ?? [],
        brand_guidelines: property.brandGuidelines ?? "",
        allowed_locations: property.allowedLocations,
        excluded_locations: property.excludedLocations,
        pages,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id,name,city,state" },
    )
    .select("id")
    .single();

  if (error || !data) {
    memoryProperties.set(id, propertyRecord);
    return { propertyId: id };
  }
  return { propertyId: data.id as string };
}

export async function getPropertyProfile(
  propertyId: string,
  tenantId: string = "default",
  dbOverride?: SupabaseClient
): Promise<PropertyRecord | null> {
  const scopedTenant = normalizeTenantId(tenantId);
  const db = getDb(dbOverride);
  if (!db) {
    const entry = memoryProperties.get(propertyId);
    if (!entry || entry.tenantId !== scopedTenant) return null;
    return entry;
  }

  const { data, error } = await db
    .from("properties")
    .select("*")
    .eq("id", propertyId)
    .eq("tenant_id", scopedTenant)
    .single();

  if (error || !data) {
    return null;
  }

  return mapDbPropertyRow(data as Record<string, unknown>, scopedTenant);
}

export async function listProperties(
  clientId?: string,
  tenantId: string = "default",
  dbOverride?: SupabaseClient
): Promise<PropertyRecord[]> {
  const scopedTenant = normalizeTenantId(tenantId);
  const db = getDb(dbOverride);
  if (!db) {
    const all = Array.from(memoryProperties.values()).filter((p) => p.tenantId === scopedTenant);
    if (clientId) return all.filter((p) => p.clientId === clientId);
    return all;
  }

  let query = db
    .from("properties")
    .select("*")
    .eq("tenant_id", scopedTenant)
    .order("name");
  if (clientId) {
    query = query.eq("client_id", clientId);
  }
  const { data, error } = await query;
  if (error || !data) {
    return [];
  }
  return data.map((d) => mapDbPropertyRow(d as Record<string, unknown>, scopedTenant));
}

export interface SearchTenantPropertiesResult {
  total: number;
  matches: Array<{
    id: string;
    name: string;
    brand: string;
    city: string;
    state: string;
    url: string;
    category: string;
  }>;
}

export async function searchPropertiesForTenant(opts: {
  tenantId: string;
  query?: string;
  limit?: number;
  db?: SupabaseClient;
}): Promise<SearchTenantPropertiesResult> {
  const scopedTenant = normalizeTenantId(opts.tenantId);
  const q = (opts.query ?? "").trim().toLowerCase();
  const limit = Number.isFinite(opts.limit ?? 20) ? Math.min(50, Math.max(1, opts.limit ?? 20)) : 20;

  const tenantRows = await listProperties(undefined, scopedTenant, opts.db);
  const filtered = q
    ? tenantRows.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.state.toLowerCase().includes(q) ||
          (p.propertyType ?? "").toLowerCase().includes(q)
      )
    : tenantRows;

  return {
    total: tenantRows.length,
    matches: filtered.slice(0, limit).map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      city: p.city,
      state: p.state,
      url: p.url ?? "",
      category: p.propertyType ?? "",
    })),
  };
}
