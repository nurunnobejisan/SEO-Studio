/**
 * Storage descriptors: one honest answer to "will this data still be here
 * after a deploy?".
 *
 * Every in-memory store in the app (property profiles, crawl caches, crawl
 * runs) is per-instance: it disappears on every restart or redeploy. UI and
 * API surfaces must label that as ephemeral rather than implying durability.
 */

export interface StorageDescriptor {
  /** True only when records survive a deploy/restart of this server. */
  persistent: boolean;
  /** Human-readable label for the UI. */
  label: string;
}

export const EPHEMERAL_STORAGE: StorageDescriptor = {
  persistent: false,
  label: "in-memory (ephemeral — this server instance only)",
};

export const DURABLE_STORAGE: StorageDescriptor = {
  persistent: true,
  label: "Supabase (durable)",
};

/** Public docs link used wherever ephemeral storage needs a setup hint. */
export const SETUP_FREE_STACK_URL =
  "https://github.com/nurunnobejisan/SEO-Studio/blob/main/docs/SETUP_FREE_STACK.md";

/** Pick the descriptor for a store backed by Supabase only when configured. */
export function storageDescriptor(isDurable: boolean): StorageDescriptor {
  return isDurable ? DURABLE_STORAGE : EPHEMERAL_STORAGE;
}

/**
 * Raised when a durable store is required but Supabase has not been configured.
 * API routes map this to a 503 with `code: "storage_not_configured"` so the UI
 * can show setup instructions instead of pretending work was saved.
 */
export class StorageNotConfiguredError extends Error {
  readonly code = "storage_not_configured";
  readonly statusCode = 503;

  constructor() {
    super(
      "Durable storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel " +
        "(free Supabase project) and run supabase/migrations/*.sql. See docs/SETUP_FREE_STACK.md.",
    );
    this.name = "StorageNotConfiguredError";
  }
}

/**
 * In-memory stores are only safe in local development and tests. On Vercel
 * each request may land on a different instance, so production requires the
 * durable Supabase store unless the operator explicitly opts out.
 */
export function memoryStoreAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_EPHEMERAL_STORAGE === "true";
}

/** Use this at the top of every non-Supabase branch of a durable store. */
export function requireMemoryStore(): void {
  if (!memoryStoreAllowed()) throw new StorageNotConfiguredError();
}
