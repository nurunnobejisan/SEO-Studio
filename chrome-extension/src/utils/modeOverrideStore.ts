export type ExtensionAuditMode = "auto" | "universal" | "hotel";
export type ResolvedAuditMode = "universal" | "hotel";

const STORAGE_KEY = "seo_studio_mode_overrides_v1";
const memoryFallback = new Map<string, Exclude<ExtensionAuditMode, "auto">>();

function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, "");
}

async function readAllOverrides(): Promise<Record<string, Exclude<ExtensionAuditMode, "auto">>> {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      const raw = result?.[STORAGE_KEY];
      if (raw && typeof raw === "object") {
        return raw as Record<string, Exclude<ExtensionAuditMode, "auto">>;
      }
      return {};
    }
  } catch {
    // Fall back to in-memory store outside extension context
  }
  const obj: Record<string, Exclude<ExtensionAuditMode, "auto">> = {};
  memoryFallback.forEach((v, k) => {
    obj[k] = v;
  });
  return obj;
}

async function writeAllOverrides(
  overrides: Record<string, Exclude<ExtensionAuditMode, "auto">>
): Promise<void> {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: overrides });
      return;
    }
  } catch {
    // Fall back to in-memory store
  }
  memoryFallback.clear();
  for (const [k, v] of Object.entries(overrides)) {
    memoryFallback.set(k, v);
  }
}

export async function getModeOverride(hostname: string): Promise<ExtensionAuditMode> {
  const host = normalizeHost(hostname);
  if (!host) return "auto";
  const all = await readAllOverrides();
  return all[host] ?? "auto";
}

export async function setModeOverride(
  hostname: string,
  mode: ExtensionAuditMode
): Promise<void> {
  const host = normalizeHost(hostname);
  if (!host) return;
  const all = await readAllOverrides();
  if (mode === "auto") {
    delete all[host];
  } else {
    all[host] = mode;
  }
  await writeAllOverrides(all);
}

export function resolveEffectiveMode(
  override: ExtensionAuditMode,
  autoDetected: ResolvedAuditMode
): { mode: ResolvedAuditMode; source: "auto-detected" | "operator-overridden" } {
  if (override === "auto") {
    return { mode: autoDetected, source: "auto-detected" };
  }
  return { mode: override, source: "operator-overridden" };
}
