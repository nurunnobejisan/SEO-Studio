/**
 * Chrome MV3 Side-Panel Diagnostics for `banglish-normalizer` & offline `seo-studio:9b`.
 *
 * Imports the canonical TypeScript implementations directly so extension,
 * web app, and CLI share one source of truth with zero network calls required.
 */

import {
  canonicalizeBanglishToken,
  extractBanglishTokens,
  normalizeBanglaText,
} from "../../../src/core/i18n-seo/banglish";
import { detectLanguage } from "../../../src/core/i18n-seo/detect";
import type { DetectedLanguage } from "../../../src/core/i18n-seo/types";
import type { PageAuditData } from "../types/extension";
import {
  META_DESC_PIXEL_LIMIT,
  TITLE_PIXEL_LIMIT,
  calculatePixelWidth,
} from "../utils/pixelCalculator";
import { isForbiddenHost } from "./egress-policy";

export const OFFLINE_MODEL_ID = "seo-studio:9b";

export interface BanglaNormalizerDiagnostic {
  detected: DetectedLanguage;
  normalizedTitle: string;
  normalizedMetaDesc: string;
  banglishTokens: Array<{ raw: string; canonical: string }>;
  titlePixelWidth: number;
  titleOverBudget: boolean;
  metaDescPixelWidth: number;
  metaDescOverBudget: boolean;
  mixedScriptWarning: string | null;
}

export interface OfflineSeoDiagnostic {
  modelId: typeof OFFLINE_MODEL_ID;
  provenance: "deterministic-offline" | "own-model";
  targetLanguage: "en" | "bn" | "bn-Latn";
  detectedSchemas: string[];
  gaps: string[];
  summary: string;
}

export interface OfflineSeoBackendStatus {
  reachable: boolean;
  modelId: string;
  mode: string;
  customModelConfigured: boolean;
  offlineCapable: boolean;
  error?: string;
}

export function runBanglaNormalizerDiagnostic(data: PageAuditData): BanglaNormalizerDiagnostic {
  const sampleText = [data.title, data.metaDesc, ...data.h1Elements, ...data.h2Elements.slice(0, 4)]
    .filter(Boolean)
    .join(" ");

  const detected = detectLanguage({
    title: data.title,
    text: sampleText,
    htmlLang: data.language,
    contentLanguage: data.contentLanguage,
    hreflangAlternates: data.hreflangAlternates,
  });

  const normalizedTitle = normalizeBanglaText(data.title ?? "", { digitsTo: "keep" });
  const normalizedMetaDesc = normalizeBanglaText(data.metaDesc ?? "", { digitsTo: "keep" });
  const rawTokens = extractBanglishTokens(`${normalizedTitle} ${normalizedMetaDesc} ${data.h1Elements.join(" ")}`);
  const banglishTokens = rawTokens.map((raw) => ({
    raw,
    canonical: canonicalizeBanglishToken(raw),
  }));

  const titlePixelWidth = calculatePixelWidth(normalizedTitle, 20);
  const metaDescPixelWidth = calculatePixelWidth(normalizedMetaDesc, 14);

  let mixedScriptWarning: string | null = null;
  if (detected.script === "mixed") {
    mixedScriptWarning = "Title/copy mixes Bengali and Latin scripts (≥20% each).";
  } else if (
    detected.language.toLowerCase().startsWith("en") &&
    detected.script === "bengali"
  ) {
    mixedScriptWarning = `Page declares "${detected.language}" but renders Bengali script copy.`;
  } else if (
    detected.language.toLowerCase().startsWith("en") &&
    banglishTokens.length >= 2
  ) {
    mixedScriptWarning = `Page declares "${detected.language}" with ${banglishTokens.length} romanised Banglish tokens.`;
  }

  return {
    detected,
    normalizedTitle,
    normalizedMetaDesc,
    banglishTokens,
    titlePixelWidth,
    titleOverBudget: titlePixelWidth > TITLE_PIXEL_LIMIT,
    metaDescPixelWidth,
    metaDescOverBudget: metaDescPixelWidth > META_DESC_PIXEL_LIMIT,
    mixedScriptWarning,
  };
}

export function runOfflineSeoDiagnostic(
  data: PageAuditData,
  bangla: BanglaNormalizerDiagnostic,
): OfflineSeoDiagnostic {
  const targetLanguage: "en" | "bn" | "bn-Latn" =
    bangla.detected.language === "bn" || bangla.detected.script === "bengali"
      ? "bn"
      : bangla.detected.language === "bn-Latn" || bangla.banglishTokens.length >= 2
        ? "bn-Latn"
        : "en";

  const detectedSchemas = data.schemas
    .map((s) => String(s["@type"] ?? "").trim())
    .filter(Boolean);

  const gaps: string[] = [];
  if (!data.title?.trim()) gaps.push("Missing <title> tag");
  else if (bangla.titleOverBudget) {
    gaps.push(`Title exceeds ${TITLE_PIXEL_LIMIT}px budget (${bangla.titlePixelWidth}px)`);
  }
  if (!data.metaDesc?.trim()) gaps.push("Missing meta description");
  else if (bangla.metaDescOverBudget) {
    gaps.push(`Meta description exceeds ${META_DESC_PIXEL_LIMIT}px budget (${bangla.metaDescPixelWidth}px)`);
  }
  if (data.h1Elements.length === 0) gaps.push("Missing primary H1 heading");
  if (detectedSchemas.length === 0) gaps.push("No JSON-LD structured data detected");
  if (bangla.mixedScriptWarning) gaps.push(bangla.mixedScriptWarning);

  const summary =
    gaps.length === 0
      ? `Offline ${OFFLINE_MODEL_ID} check passed (${targetLanguage}, ${detectedSchemas.length} schema block(s)).`
      : `Offline ${OFFLINE_MODEL_ID} found ${gaps.length} grounded issue(s) for locale ${targetLanguage}.`;

  return {
    modelId: OFFLINE_MODEL_ID,
    provenance: "deterministic-offline",
    targetLanguage,
    detectedSchemas,
    gaps,
    summary,
  };
}

export async function probeOfflineSeoBackend(
  apiUrl: string,
): Promise<OfflineSeoBackendStatus> {
  try {
    const parsed = new URL(apiUrl);
    if (isForbiddenHost(parsed.hostname)) {
      return {
        reachable: false,
        modelId: OFFLINE_MODEL_ID,
        mode: "blocked",
        customModelConfigured: false,
        offlineCapable: true,
        error: `Blocked hosted endpoint: ${parsed.hostname}`,
      };
    }
    const endpoint = `${parsed.origin}/api/ai/offline-seo`;
    const res = await fetch(endpoint, {
      method: "GET",
      credentials: "include",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return {
        reachable: false,
        modelId: OFFLINE_MODEL_ID,
        mode: "offline",
        customModelConfigured: false,
        offlineCapable: true,
        error: `HTTP ${res.status} from /api/ai/offline-seo`,
      };
    }
    const json = (await res.json()) as {
      modelId?: string;
      mode?: string;
      customModelConfigured?: boolean;
      offlineCapable?: boolean;
    };
    return {
      reachable: true,
      modelId: json.modelId ?? OFFLINE_MODEL_ID,
      mode: json.mode ?? "self",
      customModelConfigured: Boolean(json.customModelConfigured),
      offlineCapable: json.offlineCapable ?? true,
    };
  } catch (err) {
    return {
      reachable: false,
      modelId: OFFLINE_MODEL_ID,
      mode: "offline",
      customModelConfigured: false,
      offlineCapable: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
