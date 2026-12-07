import type { CrawlPageRecord } from "@/core/crawler";
import type { Property } from "@/lib/types";

export type WebsiteVertical =
  | "hotel"
  | "ecommerce"
  | "saas"
  | "publisher"
  | "local-business"
  | "finance"
  | "real-estate"
  | "general";

const VERTICAL_LABELS: Record<WebsiteVertical, string> = {
  hotel: "Hospitality & Lodging",
  ecommerce: "E-Commerce & Retail",
  saas: "Software & SaaS",
  publisher: "Media, Blog & Publishing",
  "local-business": "Local Business & Services",
  finance: "Finance & Banking",
  "real-estate": "Real Estate & Property",
  general: "Business & Web",
};

export function formatVerticalLabel(vertical: WebsiteVertical): string {
  return VERTICAL_LABELS[vertical];
}

export function isPlaceholderMarket(city?: string | null, state?: string | null): boolean {
  const c = (city ?? "").trim().toLowerCase();
  const s = (state ?? "").trim().toLowerCase();
  if (!c || c === "us" || c === "usa" || c === "global" || c === "n/a") {
    return true;
  }
  return c === s;
}

export function isPlaceholderBrand(brand?: string | null): boolean {
  const b = (brand ?? "").trim().toLowerCase();
  return !b || b === "independent" || b === "none" || b === "n/a";
}

function parseJsonLdTypes(jsonLdBlocks: string[]): string[] {
  const types: string[] = [];
  for (const raw of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        const graph = Array.isArray(obj["@graph"]) ? obj["@graph"] : [obj];
        for (const item of graph) {
          if (!item || typeof item !== "object") continue;
          const t = (item as Record<string, unknown>)["@type"];
          if (typeof t === "string") types.push(t);
          else if (Array.isArray(t)) {
            for (const entry of t) if (typeof entry === "string") types.push(entry);
          }
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return types;
}

/**
 * Detect the website's industry vertical from crawled page metadata, JSON-LD,
 * URL paths, and property info so prompts and deterministic outputs work for
 * all website types (not only hospitality).
 */
export function detectWebsiteVertical(
  pages: Array<Pick<CrawlPageRecord, "url" | "title" | "metaDescription" | "h1H6" | "jsonLd">>,
  property?: Partial<Pick<Property, "name" | "brand" | "url" | "notes">>,
): WebsiteVertical {
  const schemaTypes = pages.flatMap((p) => parseJsonLdTypes(p.jsonLd)).map((t) => t.toLowerCase());
  const textCorpus = [
    property?.name ?? "",
    property?.brand ?? "",
    property?.url ?? "",
    property?.notes ?? "",
    ...pages.slice(0, 20).flatMap((p) => [
      p.url,
      p.title ?? "",
      p.metaDescription ?? "",
      ...p.h1H6.slice(0, 5).map((h) => h.text),
    ]),
  ]
    .join(" ")
    .toLowerCase();

  if (
    schemaTypes.some((t) => /^(?:hotel|lodgingbusiness|resort|bedandbreakfast|motel|hostel|vacationrental)$/.test(t)) ||
    /\b(?:hotel|resort|lodging|guest\s*rooms?|check-?in|book\s+(?:a\s+)?(?:room|stay)|concierge|suite\s+rates)\b/i.test(
      textCorpus,
    )
  ) {
    return "hotel";
  }

  if (
    schemaTypes.some((t) => /^(?:product|store|offercatalog)$/.test(t)) ||
    /(?:\/products\/|\/collections\/|\/shop\b|\/cart\b|\badd to cart\b|\bfree shipping\b|\bbuy now\b)/i.test(
      textCorpus,
    )
  ) {
    return "ecommerce";
  }

  if (
    schemaTypes.some((t) => /^(?:softwareapplication|webapplication)$/.test(t)) ||
    /(?:\/pricing\b|\/integrations\b|\/docs\b|\/changelog\b|\bsaas\b|\bplatform\b|\bfree trial\b|\bapi docs\b)/i.test(
      textCorpus,
    )
  ) {
    return "saas";
  }

  if (
    schemaTypes.some((t) => /^(?:financialproduct|bankorcreditunion|insuranceagency)$/.test(t)) ||
    /\b(?:mortgage|credit card|checking account|apr|loan rates|wealth management|brokerage)\b/i.test(textCorpus)
  ) {
    return "finance";
  }

  if (
    schemaTypes.some((t) => /^(?:realestatelisting|residence|apartment)$/.test(t)) ||
    /\b(?:homes for sale|real estate|apartments for rent|mls|open house|floor plans)\b/i.test(textCorpus)
  ) {
    return "real-estate";
  }

  if (
    schemaTypes.some((t) => /^(?:article|newsarticle|blogposting)$/.test(t)) ||
    /(?:\/blog\b|\/articles\b|\/news\b|\beditorial\b|\bmagazine\b|\bread more\b)/i.test(textCorpus)
  ) {
    return "publisher";
  }

  if (
    schemaTypes.some((t) => /^(?:localbusiness|restaurant|bakery|cafe|foodestablishment)$/.test(t)) ||
    /\b(?:book an appointment|free estimate|service area|opening hours|menu|directions)\b/i.test(textCorpus)
  ) {
    return "local-business";
  }

  return "general";
}

function stripCodeFences(rawText: string): string {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return rawText.trim();
}

/**
 * Extracts a JSON array from model output, tolerating markdown fences,
 * surrounding prose, wrapper objects (`{ rows }`, `{ items }`, `{ data }`),
 * or a single JSON object.
 */
export function extractJsonArray(rawText: string): unknown[] | null {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) return null;

  const tryParse = (candidate: string): unknown[] | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        for (const key of ["rows", "items", "data", "results", "findings"]) {
          if (Array.isArray(obj[key])) return obj[key] as unknown[];
        }
        return [obj];
      }
    } catch {
      // fall through
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) {
    const sliced = tryParse(cleaned.slice(arrStart, arrEnd + 1));
    if (sliced) return sliced;
  }

  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  if (objStart !== -1 && objEnd > objStart) {
    const sliced = tryParse(cleaned.slice(objStart, objEnd + 1));
    if (sliced) return sliced;
  }

  return null;
}

/**
 * Extracts a JSON object from model output, tolerating markdown fences and
 * surrounding prose.
 */
export function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) return null;

  const tryObj = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      if (Array.isArray(parsed)) {
        return { rows: parsed };
      }
    } catch {
      // ignore
    }
    return null;
  };

  const direct = tryObj(cleaned);
  if (direct) return direct;

  const objStart = cleaned.indexOf("{");
  const objEnd = cleaned.lastIndexOf("}");
  if (objStart !== -1 && objEnd > objStart) {
    const sliced = tryObj(cleaned.slice(objStart, objEnd + 1));
    if (sliced) return sliced;
  }

  const arrStart = cleaned.indexOf("[");
  const arrEnd = cleaned.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) {
    const sliced = tryObj(cleaned.slice(arrStart, arrEnd + 1));
    if (sliced) return sliced;
  }

  return null;
}

export function truncateAtWordBoundary(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const clipped = normalized.slice(0, maxChars).trimEnd();
  const lastSpace = clipped.lastIndexOf(" ");
  if (lastSpace >= Math.max(8, Math.floor(maxChars / 2))) {
    return clipped.slice(0, lastSpace).replace(/[\s,;:|/-]+$/, "");
  }
  return clipped;
}

export function humanizeSlug(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    if (!pathname) return "Home";
    const last = pathname.split("/").pop() || pathname;
    return last
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return "Home";
  }
}
