import { normalizeKeyword } from "@/lib/engine/normalize";
import type { PropertyIdentity } from "./schemas";

export const KEYWORD_STORAGE_PREFIX = "seo_studio_keywords_v1";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "msclkid",
]);

/**
 * Property identity is always name + URL. No trained/demo or other property's
 * data can be reached through this key.
 */
export function normalizePropertyIdentity(property: PropertyIdentity): PropertyIdentity {
  return {
    name: normalizeKeyword(property.name ?? ""),
    url: normalizePropertyUrl(property.url ?? ""),
  };
}

export function normalizePropertyUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "");
    const query = [...url.searchParams.entries()]
      .filter(([key]) => !TRACKING_PARAMS.has(key.toLowerCase()))
      .sort(([a], [b]) => a.localeCompare(b));
    const search = query.length ? `?${new URLSearchParams(query).toString()}` : "";
    // Protocol and fragments do not change property identity; paths do.
    return `https://${host}${path}${search}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

export function propertyIdentityKey(identity: PropertyIdentity): string {
  return `${identity.name}|${identity.url}`;
}

/** Versioned, per-property localStorage key. */
export function keywordStorageKey(identity: PropertyIdentity): string {
  const normalized = normalizePropertyIdentity(identity);
  return `${KEYWORD_STORAGE_PREFIX}:${encodeURIComponent(normalized.name)}:${encodeURIComponent(normalized.url)}`;
}

export function propertyDisplayName(property: PropertyIdentity): string {
  return String(property.name ?? "").trim() || "this property";
}
