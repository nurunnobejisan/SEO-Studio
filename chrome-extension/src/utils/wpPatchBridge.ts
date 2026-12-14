import type { PageAuditData } from "../types/extension";

export interface WpPatchOperation {
  field: "title" | "meta_description" | "canonical" | "json_ld" | "robots_txt" | "llms_txt";
  currentValue: string | null;
  proposedValue: string;
}

export interface WpPatchPayload {
  schemaVersion: "4.0.0";
  targetUrl: string;
  hostname: string;
  rollbackToken: string;
  generatedAt: string;
  operations: WpPatchOperation[];
}

export function createRollbackToken(hostname: string): string {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `rbk_${hostname.replace(/[^a-z0-9]/gi, "_").slice(0, 16)}_${randomPart}`;
}

export function buildWpPatchPayload(
  pageData: PageAuditData,
  overrides?: Partial<Record<WpPatchOperation["field"], string>>
): WpPatchPayload {
  let hostname = "unknown";
  try {
    hostname = new URL(pageData.url).hostname;
  } catch {
    // keep default
  }

  const operations: WpPatchOperation[] = [];

  if (overrides?.title || (!pageData.title && pageData.h1Elements?.[0])) {
    operations.push({
      field: "title",
      currentValue: pageData.title || null,
      proposedValue: overrides?.title || `${pageData.h1Elements?.[0] || hostname} | Official Site`,
    });
  }

  if (overrides?.meta_description || !pageData.ogDescription) {
    operations.push({
      field: "meta_description",
      currentValue: pageData.ogDescription || null,
      proposedValue:
        overrides?.meta_description ||
        `Explore ${pageData.title || hostname}. Verified technical SEO & structured entity summary.`,
    });
  }

  if (overrides?.canonical || !pageData.canonical) {
    operations.push({
      field: "canonical",
      currentValue: pageData.canonical || null,
      proposedValue: overrides?.canonical || pageData.url,
    });
  }

  if (overrides?.json_ld) {
    operations.push({
      field: "json_ld",
      currentValue: pageData.schemas.length > 0 ? JSON.stringify(pageData.schemas[0]) : null,
      proposedValue: overrides.json_ld,
    });
  }

  if (overrides?.robots_txt) {
    operations.push({
      field: "robots_txt",
      currentValue: null,
      proposedValue: overrides.robots_txt,
    });
  }

  if (overrides?.llms_txt) {
    operations.push({
      field: "llms_txt",
      currentValue: null,
      proposedValue: overrides.llms_txt,
    });
  }

  return {
    schemaVersion: "4.0.0",
    targetUrl: pageData.url,
    hostname,
    rollbackToken: createRollbackToken(hostname),
    generatedAt: new Date().toISOString(),
    operations,
  };
}

export function verifyRollbackToken(token: string): boolean {
  return /^rbk_[a-zA-Z0-9_]+_[a-zA-Z0-9-]{6,}$/.test(token);
}
