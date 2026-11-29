/**
 * Public, secret-free runtime health for the Operator Console.
 *
 * This is intentionally independent of the authenticated gateway health route:
 * it answers without a session, is rate-limited by the existing middleware,
 * and never includes credentials or client data.
 */

export type PlatformStorageKind = "jsonl" | "memory" | "supabase";

export interface PublicHealth {
  ok: true;
  version: string;
  storage: PlatformStorageKind;
  uptimeMs: number;
}

const STARTED_AT = Date.now();

/**
 * Report the *effective* persistence of this server instance. On Vercel the
 * NDJSON adapter writes to /tmp, which is wiped on every cold start, so it is
 * reported as ephemeral "memory" rather than durable "jsonl".
 */
export function platformStorageKind(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PlatformStorageKind {
  if (env.PLATFORM_STORAGE === "memory") return "memory";
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  if (env.VERCEL) return "memory";
  return "jsonl";
}

export function publicHealth(
  env: Readonly<Record<string, string | undefined>> = process.env,
  now = Date.now(),
): PublicHealth {
  return {
    ok: true,
    version: process.env.npm_package_version || "3.1.0",
    storage: platformStorageKind(env),
    uptimeMs: Math.max(0, now - STARTED_AT),
  };
}

export function isEphemeralStorage(kind: PlatformStorageKind | undefined): boolean {
  return kind === "memory";
}
