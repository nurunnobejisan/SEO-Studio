const MEMORY_LRU = new Map<string, { value: string; expiresAt: number }>();
const RATE_WINDOW = new Map<string, { count: number; resetAt: number }>();

export const DEFAULT_HTML_TTL_SEC = 6 * 3600; // 6 hours
export const DEFAULT_LLMS_TTL_SEC = 24 * 3600; // 24 hours

function isUpstashConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

async function upstashCmd<T = unknown>(cmd: Array<string | number>): Promise<T | null> {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!baseUrl || !token) return null;
  try {
    const res = await fetch(baseUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T };
    return json.result ?? null;
  } catch {
    return null;
  }
}

export async function cacheGetJson<T>(
  key: string,
  headers?: Headers
): Promise<{ hit: boolean; data: T | null; backend: "upstash" | "memory" | "bypass" }> {
  if (headers?.get("x-seo-studio-refresh") === "1") {
    return { hit: false, data: null, backend: "bypass" };
  }

  if (isUpstashConfigured()) {
    const raw = await upstashCmd<string | null>(["GET", key]);
    if (typeof raw === "string") {
      try {
        return { hit: true, data: JSON.parse(raw) as T, backend: "upstash" };
      } catch {
        return { hit: false, data: null, backend: "upstash" };
      }
    }
    return { hit: false, data: null, backend: "upstash" };
  }

  const mem = MEMORY_LRU.get(key);
  if (mem && mem.expiresAt > Date.now()) {
    return { hit: true, data: JSON.parse(mem.value) as T, backend: "memory" };
  }
  MEMORY_LRU.delete(key);
  return { hit: false, data: null, backend: "memory" };
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSec = DEFAULT_HTML_TTL_SEC
): Promise<void> {
  const serialized = JSON.stringify(value);
  if (isUpstashConfigured()) {
    await upstashCmd(["SET", key, serialized, "EX", ttlSec]);
    return;
  }
  if (MEMORY_LRU.size >= 200) {
    const oldest = MEMORY_LRU.keys().next().value;
    if (oldest) MEMORY_LRU.delete(oldest);
  }
  MEMORY_LRU.set(key, { value: serialized, expiresAt: Date.now() + ttlSec * 1000 });
}

export async function checkDistributedRateLimit(
  identifier: string,
  limit = 30,
  windowSec = 60
): Promise<{ allowed: boolean; remaining: number; backend: "upstash" | "memory" }> {
  const bucketKey = `rl:${identifier}`;
  if (isUpstashConfigured()) {
    const count = await upstashCmd<number>(["INCR", bucketKey]);
    if (typeof count === "number") {
      if (count === 1) await upstashCmd(["EXPIRE", bucketKey, windowSec]);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        backend: "upstash",
      };
    }
  }

  const now = Date.now();
  const entry = RATE_WINDOW.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    RATE_WINDOW.set(bucketKey, { count: 1, resetAt: now + windowSec * 1000 });
    return { allowed: true, remaining: limit - 1, backend: "memory" };
  }
  entry.count += 1;
  return {
    allowed: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    backend: "memory",
  };
}
