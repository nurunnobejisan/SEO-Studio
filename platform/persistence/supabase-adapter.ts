import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "../../src/lib/supabase/database.types.ts";
import {
  COLLECTIONS,
  recordKey,
  type CollectionName,
  type PersistenceAdapter,
} from "./adapter.ts";

const MutationActionSchema = z.enum(["replace", "inject", "remove", "manual_review"]);
const PatchRiskSchema = z.enum(["low", "medium", "high"]);
const CmsPlatformSchema = z.enum(["wordpress", "shopify", "webflow", "custom"]);
const SnapshotValueSchema = z.union([z.string(), z.record(z.unknown()), z.null()]);

const PatchDiffEntrySchema = z
  .object({
    field: z.string(),
    action: MutationActionSchema,
    before: z.string(),
    after: z.string(),
    risk: PatchRiskSchema,
    autoApply: z.boolean(),
  })
  .strict();

const RecordSchemas: Record<CollectionName, z.ZodType> = {
  [COLLECTIONS.auditLog]: z
    .object({
      sequence: z.number().int().nonnegative(),
      id: z.string().min(1),
      at: z.string().min(1),
      actor: z.string(),
      role: z.enum(["viewer", "specialist", "admin"]),
      action: z.string().min(1),
      organizationId: z.string().optional(),
      targetUrl: z.string().optional(),
      patchId: z.string().optional(),
      before: z.unknown().optional(),
      after: z.unknown().optional(),
      metadata: z.record(z.unknown()).optional(),
      previousHash: z.string(),
      hash: z.string(),
    })
    .strict(),
  [COLLECTIONS.deployments]: z
    .object({
      id: z.string().min(1),
      runId: z.string(),
      patchId: z.string(),
      targetUrl: z.string(),
      platform: CmsPlatformSchema,
      status: z.enum(["deployed", "rolled_back", "queued", "rejected", "failed"]),
      actor: z.string(),
      at: z.string(),
      snapshotId: z.string().nullable(),
      diff: z.array(PatchDiffEntrySchema),
      applied: z.number().int().nonnegative(),
      rolledBack: z.boolean(),
      undone: z.boolean(),
      undoneAt: z.string().optional(),
      undoneBy: z.string().optional(),
    })
    .strict(),
  [COLLECTIONS.credentials]: z
    .object({
      id: z.string().min(1),
      platform: CmsPlatformSchema,
      label: z.string(),
      meta: z.record(z.string()),
      secret: z.string(),
      createdAt: z.string(),
      updatedAt: z.string(),
    })
    .strict(),
  [COLLECTIONS.patches]: z
    .object({
      patchId: z.string().min(1),
      auditId: z.string(),
      targetUrl: z.string(),
      mode: z.enum(["universal", "hotel"]),
      createdAt: z.string(),
      mutations: z.array(
        z
          .object({
            field: z.string(),
            action: MutationActionSchema,
            before: SnapshotValueSchema,
            after: SnapshotValueSchema,
            risk: PatchRiskSchema,
            autoApply: z.boolean(),
          })
          .strict(),
      ),
    })
    .strict(),
  [COLLECTIONS.snapshots]: z
    .object({
      id: z.string().min(1),
      version: z.number().int().positive(),
      patchId: z.string(),
      targetUrl: z.string(),
      platform: CmsPlatformSchema,
      snapshot: z.record(z.unknown()),
      createdAt: z.string(),
      reason: z.string(),
    })
    .strict(),
};

const CollectionSchema = z.enum([
  COLLECTIONS.auditLog,
  COLLECTIONS.deployments,
  COLLECTIONS.credentials,
  COLLECTIONS.patches,
  COLLECTIONS.snapshots,
]);

const JsonValueSchema: z.ZodType<Json> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(JsonValueSchema),
  ]),
);

const PlatformRecordRowSchema = z
  .object({
    workspace_id: z.string().uuid(),
    collection: CollectionSchema,
    record_key: z.string().min(1),
    payload: JsonValueSchema,
    created_at: z.string(),
    updated_at: z.string(),
  })
  .strict();

export interface SupabasePersistenceAdapterOptions {
  /** Must be authenticated with a workspace-member JWT; never use service role. */
  client: SupabaseClient<Database>;
  workspaceId: string;
}

function assertCollectionName(collection: string): CollectionName {
  const parsed = CollectionSchema.safeParse(collection);
  if (!parsed.success) {
    throw new Error(`Unsupported persistence collection: ${collection}`);
  }
  return parsed.data;
}

function parseRecord<T>(collection: CollectionName, value: unknown): T {
  return RecordSchemas[collection].parse(value) as T;
}

function toJson(value: unknown): Json {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== "string") {
    throw new Error("Persistence record could not be serialized as JSON");
  }
  const parsed: unknown = JSON.parse(serialized);
  return JsonValueSchema.parse(parsed);
}

export function createSupabasePersistenceAdapter(
  options: SupabasePersistenceAdapterOptions,
): PersistenceAdapter {
  const workspaceId = z.string().uuid().parse(options.workspaceId);
  const { client } = options;

  return {
    async readAll<T>(collection: string): Promise<T[]> {
      const name = assertCollectionName(collection);
      const { data, error } = await client
        .from("platform_records")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("collection", name)
        .order("created_at", { ascending: true });

      if (error) {
        throw new Error(`Supabase read failed for ${name}: ${error.message}`);
      }

      return (data ?? []).map((candidate) => {
        const row = PlatformRecordRowSchema.parse(candidate);
        if (row.workspace_id !== workspaceId || row.collection !== name) {
          throw new Error("Supabase returned a platform record outside the requested scope");
        }
        return parseRecord<T>(name, row.payload);
      });
    },

    async append<T>(collection: string, record: T): Promise<void> {
      const name = assertCollectionName(collection);
      const parsed = parseRecord<T>(name, record);
      const { error } = await client.from("platform_records").insert({
        workspace_id: workspaceId,
        collection: name,
        record_key: recordKey(parsed),
        payload: toJson(parsed),
      });
      if (error) {
        throw new Error(`Supabase append failed for ${name}: ${error.message}`);
      }
    },

    async put<T>(collection: string, key: string, record: T): Promise<void> {
      const name = assertCollectionName(collection);
      if (name === COLLECTIONS.auditLog) {
        throw new Error("Audit log records are append-only and cannot be replaced");
      }
      const parsed = parseRecord<T>(name, record);
      if (recordKey(parsed) !== key) {
        throw new Error(`Persistence key does not match the ${name} record`);
      }
      const { error } = await client.from("platform_records").upsert(
        {
          workspace_id: workspaceId,
          collection: name,
          record_key: key,
          payload: toJson(parsed),
        },
        { onConflict: "workspace_id,collection,record_key" },
      );
      if (error) {
        throw new Error(`Supabase upsert failed for ${name}: ${error.message}`);
      }
    },

    async remove(collection: string, key: string): Promise<void> {
      const name = assertCollectionName(collection);
      if (name === COLLECTIONS.auditLog) {
        throw new Error("Audit log records are append-only and cannot be removed");
      }
      const { error } = await client
        .from("platform_records")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("collection", name)
        .eq("record_key", key);
      if (error) {
        throw new Error(`Supabase delete failed for ${name}: ${error.message}`);
      }
    },
  };
}
