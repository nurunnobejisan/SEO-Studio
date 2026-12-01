/**
 * Strictly-typed Offline & Self-Hosted SEO/GEO Model Client (TypeScript + Zod).
 *
 * Mirrors `ml/offline_model.py` (`seo-studio:9b`) with zero `any` types and zero
 * hosted-LLM fallbacks:
 *   1. `mode="auto" | "self"`: calls `runOwnModelTask` (`custom-model -> deterministic`)
 *      and strictly validates returned JSON against Zod task schemas + `gateOutput`.
 *   2. `mode="deterministic"`: executes purely in-process offline with deterministic
 *      extractors for English (`en`), Bangla (`bn`), and Banglish (`bn-Latn`).
 */

import { z } from "zod";
import knownSchemaTypesJson from "../../../schemas/known-schema-types.json";
import { MlPageTypeLabelSchema, type MlPageTypeLabel } from "../../../schemas/ml-example";
import type { TaskKind } from "../../../ai/types";
import { getCustomModelSettings, isCustomModelConfigured, runOwnModelTask } from "./custom-model";
import { getAiMode } from "./models";
import { gateOutput } from "./output-gates";

export const DEFAULT_OFFLINE_MODEL_ID = "seo-studio:9b";
export const KNOWN_SCHEMA_TYPE_LIST: readonly string[] = knownSchemaTypesJson;
const KNOWN_SCHEMA_TYPE_SET: ReadonlySet<string> = new Set(KNOWN_SCHEMA_TYPE_LIST);

export const SeoLanguageSchema = z.enum(["en", "bn", "bn-Latn"]);
export type SeoLanguage = z.infer<typeof SeoLanguageSchema>;

export const OfflineTaskNameSchema = z.enum([
  "metadata_generation",
  "metadata_generation_bn",
  "schema_generation",
  "page_classification",
  "entity_gap_analysis",
  "rag_synthesis",
  "full",
]);
export type OfflineTaskName = z.infer<typeof OfflineTaskNameSchema>;

export const SingleOfflineTaskNameSchema = z.enum([
  "metadata_generation",
  "metadata_generation_bn",
  "schema_generation",
  "page_classification",
  "entity_gap_analysis",
  "rag_synthesis",
]);
export type SingleOfflineTaskName = z.infer<typeof SingleOfflineTaskNameSchema>;

export const OfflineExecutionModeSchema = z.enum(["auto", "self", "deterministic"]);
export type OfflineExecutionMode = z.infer<typeof OfflineExecutionModeSchema>;

export const ModelProvenanceSchema = z.enum(["own-model", "deterministic-offline"]);
export type ModelProvenance = z.infer<typeof ModelProvenanceSchema>;

const HttpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "URL must be an absolute http:// or https:// URL" },
  );

export const KnownSchemaTypeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => KNOWN_SCHEMA_TYPE_SET.has(value), {
    message: "Unsupported Schema.org @type",
  });

export const RagContextChunkSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    url: HttpUrlSchema,
    heading: z.string().trim().max(240).optional(),
    content: z.string().trim().min(1).max(8000),
    score: z.number().min(0).max(1).optional(),
  })
  .strict();
export type RagContextChunk = z.infer<typeof RagContextChunkSchema>;

export const SeoPageInputSchema = z
  .object({
    url: HttpUrlSchema,
    title: z.string().trim().max(300).optional(),
    metaDescription: z.string().trim().max(600).optional(),
    h1: z.string().trim().max(300).optional(),
    headings: z.array(z.string().trim().min(1)).max(60).default([]),
    bodyText: z.string().max(40000).default(""),
    brand: z.string().trim().max(160).optional(),
    city: z.string().trim().max(120).optional(),
    vertical: z.string().trim().min(1).max(64).default("general"),
    targetLanguage: SeoLanguageSchema.default("en"),
    focusKeyword: z.string().trim().max(120).optional(),
    existingSchemaTypes: z.array(z.string().trim().min(1)).max(40).default([]),
    ragChunks: z.array(RagContextChunkSchema).max(25).default([]),
    question: z.string().trim().max(600).optional(),
  })
  .strict();
export type SeoPageInput = z.input<typeof SeoPageInputSchema>;
export type NormalizedSeoPageInput = z.output<typeof SeoPageInputSchema>;

export const MetadataResultSchema = z
  .object({
    title: z.string().trim().min(1).max(60),
    metaDescription: z.string().trim().min(1).max(160),
    h1: z.string().trim().min(1).max(160),
    focusKeyword: z.string().trim().min(1).max(100),
    language: SeoLanguageSchema,
  })
  .strict();
export type MetadataResult = z.infer<typeof MetadataResultSchema>;

export const SchemaResultSchema = z
  .object({
    primaryType: KnownSchemaTypeSchema,
    additionalTypes: z.array(KnownSchemaTypeSchema).max(10).default([]),
    jsonLd: z
      .record(z.unknown())
      .refine(
        (node) => typeof node["@context"] === "string" && String(node["@context"]).includes("schema.org"),
        { message: "jsonLd['@context'] must reference https://schema.org" },
      )
      .refine(
        (node) => {
          const rawType = node["@type"];
          if (typeof rawType === "string") return KNOWN_SCHEMA_TYPE_SET.has(rawType);
          if (Array.isArray(rawType) && typeof rawType[0] === "string") {
            return KNOWN_SCHEMA_TYPE_SET.has(rawType[0]);
          }
          return false;
        },
        { message: "jsonLd['@type'] must be in KNOWN_SCHEMA_TYPES" },
      ),
    rationale: z.string().trim().min(1).max(600),
  })
  .strict();
export type SchemaResult = z.infer<typeof SchemaResultSchema>;

export const PageClassificationResultSchema = z
  .object({
    pageType: MlPageTypeLabelSchema,
    confidence: z.number().min(0).max(1),
    recommendedSchemaTypes: z.array(KnownSchemaTypeSchema).min(1).max(8),
    signals: z.array(z.string().trim().min(1)).min(1).max(12),
  })
  .strict();
export type PageClassificationResult = z.infer<typeof PageClassificationResultSchema>;

export const EntityGapCategorySchema = z.enum(["topic", "attribute", "faq", "schema", "local_signal"]);
export type EntityGapCategory = z.infer<typeof EntityGapCategorySchema>;

export const EntityGapPrioritySchema = z.enum(["high", "medium", "low"]);
export type EntityGapPriority = z.infer<typeof EntityGapPrioritySchema>;

export const EntityGapItemSchema = z
  .object({
    entity: z.string().trim().min(1).max(120),
    category: EntityGapCategorySchema,
    priority: EntityGapPrioritySchema,
    evidenceGap: z.string().trim().min(1).max(320),
  })
  .strict();
export type EntityGapItem = z.infer<typeof EntityGapItemSchema>;

export const EntityGapResultSchema = z
  .object({
    coveredEntities: z.array(z.string().trim().min(1)).max(30),
    missingGaps: z.array(EntityGapItemSchema).max(20),
    recommendedHeadings: z.array(z.string().trim().min(1)).max(15),
  })
  .strict();
export type EntityGapResult = z.infer<typeof EntityGapResultSchema>;

export const RagCitationSchema = z
  .object({
    chunkId: z.string().trim().min(1).max(128),
    url: HttpUrlSchema,
    quoteExcerpt: z.string().trim().min(1).max(300),
  })
  .strict();
export type RagCitation = z.infer<typeof RagCitationSchema>;

export const RagSynthesisResultSchema = z
  .object({
    answer: z.string().trim().min(1).max(3000),
    citations: z.array(RagCitationSchema).max(15),
    groundedOnly: z.boolean(),
    missingInformation: z.array(z.string().trim().min(1)).max(10).default([]),
  })
  .strict();
export type RagSynthesisResult = z.infer<typeof RagSynthesisResultSchema>;

export const ExecutionMetadataSchema = z
  .object({
    modelId: z.string().trim().min(1).max(120),
    provenance: ModelProvenanceSchema,
    offlineCapable: z.literal(true),
    latencyMs: z.number().int().min(0),
    fallbackReason: z.string().trim().min(1).max(300).optional(),
  })
  .strict();
export type ExecutionMetadata = z.infer<typeof ExecutionMetadataSchema>;

export const TaskOutputUnionSchema = z.union([
  MetadataResultSchema,
  SchemaResultSchema,
  PageClassificationResultSchema,
  EntityGapResultSchema,
  RagSynthesisResultSchema,
]);
export type TaskOutputUnion = z.infer<typeof TaskOutputUnionSchema>;

export const TaskExecutionEnvelopeSchema = z
  .object({
    task: SingleOfflineTaskNameSchema,
    output: TaskOutputUnionSchema,
    meta: ExecutionMetadataSchema,
  })
  .strict();
export type TaskExecutionEnvelope = z.infer<typeof TaskExecutionEnvelopeSchema>;

export const FullSeoBundleSchema = z
  .object({
    inputUrl: HttpUrlSchema,
    targetLanguage: SeoLanguageSchema,
    classification: PageClassificationResultSchema,
    metadata: MetadataResultSchema,
    metadataBn: MetadataResultSchema.optional(),
    schemaMarkup: SchemaResultSchema,
    entityGaps: EntityGapResultSchema,
    ragSynthesis: RagSynthesisResultSchema.optional(),
    meta: ExecutionMetadataSchema,
  })
  .strict();
export type FullSeoBundle = z.infer<typeof FullSeoBundleSchema>;

export const OfflineSeoRunRequestSchema = z
  .object({
    task: OfflineTaskNameSchema.default("full"),
    mode: OfflineExecutionModeSchema.default("auto"),
    includeBanglaVariant: z.boolean().default(true),
    input: SeoPageInputSchema,
  })
  .strict();
export type OfflineSeoRunRequest = z.input<typeof OfflineSeoRunRequestSchema>;

const WHITESPACE_RE = /\s+/g;
const WORD_RE = /[A-Za-z0-9\u0980-\u09FF][A-Za-z0-9\u0980-\u09FF'-]*/g;
const BENGALI_SCRIPT_RE = /[\u0980-\u09FF]/;

export function truncateAtWordBoundary(value: string, maxChars: number): string {
  const normalized = value.replace(WHITESPACE_RE, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const clipped = normalized.slice(0, maxChars).trimEnd();
  const lastSpace = clipped.lastIndexOf(" ");
  if (lastSpace >= Math.max(12, Math.floor(maxChars / 2))) {
    return clipped.slice(0, lastSpace).replace(/[\s,;:-]+$/, "");
  }
  return clipped;
}

function deriveBrand(page: NormalizedSeoPageInput): string {
  if (page.brand) return page.brand;
  try {
    const host = new URL(page.url).hostname.replace(/^www\./, "");
    const stem = host.split(".")[0] || "Site";
    return stem
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  } catch {
    return "Site";
  }
}

function deriveTopic(page: NormalizedSeoPageInput): string {
  const candidates = [page.h1, page.title, ...page.headings];
  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return candidate.replace(WHITESPACE_RE, " ").trim();
    }
  }
  try {
    const pathname = new URL(page.url).pathname.replace(/^\/+|\/+$/g, "");
    if (pathname) {
      const slug = pathname.split("/").pop() || "";
      return slug.replace(/[-_]+/g, " ").trim() || deriveBrand(page);
    }
  } catch {
    // Fallback below
  }
  return deriveBrand(page);
}

function deriveFocusKeyword(page: NormalizedSeoPageInput, language: SeoLanguage): string {
  if (page.focusKeyword) return truncateAtWordBoundary(page.focusKeyword, 100);
  const topic = deriveTopic(page);
  if (language === "bn" && page.city) {
    return truncateAtWordBoundary(`${page.city} ${topic}`, 100);
  }
  const tokens = topic.toLowerCase().match(WORD_RE) ?? [];
  if (tokens.length === 0) return deriveBrand(page).toLowerCase();
  return truncateAtWordBoundary(tokens.slice(0, 4).join(" "), 100);
}

export function deterministicClassifyPage(input: SeoPageInput): PageClassificationResult {
  const page = SeoPageInputSchema.parse(input);
  let pathname = "";
  try {
    pathname = new URL(page.url).pathname;
  } catch {
    pathname = "";
  }
  const primaryIdentity = [pathname, page.title ?? "", page.h1 ?? ""].join(" ").toLowerCase();
  const haystack = [
    primaryIdentity,
    page.headings.slice(0, 10).join(" "),
    page.bodyText.slice(0, 1500),
    page.vertical,
  ]
    .join(" ")
    .toLowerCase();

  let pageType: MlPageTypeLabel = "landing_page";
  let recommended: string[] = ["WebPage", "Organization"];
  const signals: string[] = [];

  if (/(?:faq|frequently asked|জিজ্ঞাসা|প্রশ্ন)/.test(primaryIdentity)) {
    pageType = "faq";
    recommended = ["FAQPage", "Question", "Answer", "WebPage"];
    signals.push("faq-markers");
  } else if (/(?:contact|যোগাযোগ|reach us)/.test(primaryIdentity)) {
    pageType = "contact";
    recommended = ["ContactPage", "Organization", "PostalAddress"];
    signals.push("contact-markers");
  } else if (/(?:dining|menu|restaurant|cafe|খাবার|রেস্তোরাঁ)/.test(primaryIdentity)) {
    pageType = "dining";
    recommended = ["Restaurant", "Menu", "WebPage"];
    signals.push("dining-markers");
  } else if (/(?:room|suite|king bed|deluxe|রুম)/.test(primaryIdentity)) {
    pageType = "room_details";
    recommended = ["Room", "Hotel", "WebPage"];
    signals.push("room-markers");
  } else if (/(?:book|reserve|checkout|বুকিং)/.test(primaryIdentity)) {
    pageType = "booking";
    recommended = ["WebPage", "Offer", "Hotel"];
    signals.push("booking-markers");
  } else if (/(?:hotel|resort|hostel|হোটেল|রিসোর্ট)/.test(haystack)) {
    pageType = "hotel_homepage";
    recommended = ["Hotel", "LodgingBusiness", "PostalAddress", "WebSite"];
    signals.push("hospitality-markers");
  } else if (/(?:spa|wellness|massage)/.test(haystack)) {
    pageType = "spa";
    recommended = ["LocalBusiness", "Offer", "WebPage"];
    signals.push("spa-markers");
  } else if (/(?:location|map|directions|অবস্থান)/.test(haystack)) {
    pageType = "location";
    recommended = ["Place", "PostalAddress", "GeoCoordinates"];
    signals.push("location-markers");
  } else if (/(?:offer|package|discount|অফার)/.test(haystack)) {
    pageType = "offers";
    recommended = ["Offer", "OfferCatalog", "WebPage"];
    signals.push("offer-markers");
  } else if (/(?:dining|menu|restaurant|cafe|খাবার|রেস্তোরাঁ)/.test(haystack)) {
    pageType = "dining";
    recommended = ["Restaurant", "Menu", "WebPage"];
    signals.push("dining-markers");
  } else if (/(?:faq|frequently asked|জিজ্ঞাসা|প্রশ্ন)/.test(haystack)) {
    pageType = "faq";
    recommended = ["FAQPage", "Question", "Answer", "WebPage"];
    signals.push("faq-markers");
  } else if (/(?:blog|guide|article|news|নিবন্ধ|গাইড)/.test(haystack)) {
    pageType = "article";
    recommended = ["Article", "BlogPosting", "BreadcrumbList"];
    signals.push("editorial-markers");
  } else {
    signals.push(`vertical:${page.vertical}`);
  }

  const validTypes = recommended.filter((entry) => KNOWN_SCHEMA_TYPE_SET.has(entry));
  return PageClassificationResultSchema.parse({
    pageType,
    confidence: signals[0]?.startsWith("vertical:") ? 0.65 : 0.82,
    recommendedSchemaTypes: validTypes.length > 0 ? validTypes : ["WebPage"],
    signals,
  });
}

export function deterministicGenerateMetadata(
  input: SeoPageInput,
  languageOverride?: SeoLanguage,
): MetadataResult {
  const page = SeoPageInputSchema.parse(input);
  const language = languageOverride ?? page.targetLanguage;
  const brand = deriveBrand(page);
  const topic = deriveTopic(page);
  const focusKeyword = deriveFocusKeyword(page, language);

  let title: string;
  let metaDescription: string;
  let h1: string;

  if (language === "bn") {
    let baseTitle = topic.toLowerCase().includes(brand.toLowerCase()) ? topic : `${topic} | ${brand}`;
    if (page.city && !baseTitle.includes(page.city) && baseTitle.length + page.city.length + 3 <= 60) {
      baseTitle = `${baseTitle} - ${page.city}`;
    }
    title = truncateAtWordBoundary(baseTitle, 60);
    const sourceText = page.metaDescription || page.bodyText;
    if (sourceText && BENGALI_SCRIPT_RE.test(sourceText)) {
      metaDescription = truncateAtWordBoundary(sourceText, 160);
    } else {
      const placeBit = page.city ? ` (${page.city})` : "";
      metaDescription = truncateAtWordBoundary(
        `${brand}${placeBit} সম্পর্কে ${topic}-এর যাচাইকৃত তথ্য, মূল বৈশিষ্ট্য ও প্রাসঙ্গিক নির্দেশিকা জানুন।`,
        160,
      );
    }
    h1 = truncateAtWordBoundary(page.h1 || topic, 160);
  } else if (language === "bn-Latn") {
    const placeBit = page.city ? ` ${page.city}` : "";
    title = truncateAtWordBoundary(`${brand}${placeBit} | ${topic}`, 60);
    metaDescription = truncateAtWordBoundary(
      `${brand}${placeBit}-er ${topic} niye dorkari tottho, service details ar contact guide ekhane dekhun.`,
      160,
    );
    h1 = truncateAtWordBoundary(page.h1 || `${brand} - ${topic}`, 160);
  } else {
    let rawTitle = topic.toLowerCase().includes(brand.toLowerCase()) ? topic : `${topic} | ${brand}`;
    if (
      page.city &&
      !rawTitle.toLowerCase().includes(page.city.toLowerCase()) &&
      rawTitle.length + page.city.length + 3 <= 60
    ) {
      rawTitle = `${topic} in ${page.city} | ${brand}`;
    }
    title = truncateAtWordBoundary(rawTitle, 60);
    const sourceText = page.metaDescription || page.bodyText;
    if (sourceText) {
      metaDescription = truncateAtWordBoundary(sourceText, 160);
    } else {
      const placePhrase = page.city ? ` in ${page.city}` : "";
      metaDescription = truncateAtWordBoundary(
        `Explore ${topic}${placePhrase} with verified details, structure, and overview from ${brand}.`,
        160,
      );
    }
    h1 = truncateAtWordBoundary(page.h1 || topic, 160);
  }

  return MetadataResultSchema.parse({
    title: title || truncateAtWordBoundary(brand, 60),
    metaDescription: metaDescription || truncateAtWordBoundary(title, 160),
    h1: h1 || title,
    focusKeyword,
    language,
  });
}

export function deterministicGenerateSchema(
  input: SeoPageInput,
  classification?: PageClassificationResult,
): SchemaResult {
  const page = SeoPageInputSchema.parse(input);
  const classified = classification ?? deterministicClassifyPage(page);
  const primaryType = classified.recommendedSchemaTypes[0] ?? "WebPage";
  const additionalTypes = classified.recommendedSchemaTypes.filter((t) => t !== primaryType).slice(0, 3);
  const brand = deriveBrand(page);
  const topic = deriveTopic(page);
  const description = truncateAtWordBoundary(page.metaDescription || page.bodyText || topic, 200);

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": primaryType,
    name: primaryType === "Article" || primaryType === "BlogPosting" || primaryType === "FAQPage" ? topic : brand,
    url: page.url,
    description,
  };

  if (
    page.city &&
    ["Hotel", "LodgingBusiness", "LocalBusiness", "Restaurant", "Place"].includes(primaryType)
  ) {
    jsonLd.address = {
      "@type": "PostalAddress",
      addressLocality: page.city,
    };
  }

  return SchemaResultSchema.parse({
    primaryType,
    additionalTypes,
    jsonLd,
    rationale: `Selected ${primaryType} from page classification (${classified.pageType}) using only grounded identity, URL, and location attributes.`,
  });
}

export function deterministicAnalyzeEntityGaps(
  input: SeoPageInput,
  classification?: PageClassificationResult,
): EntityGapResult {
  const page = SeoPageInputSchema.parse(input);
  const classified = classification ?? deterministicClassifyPage(page);
  const covered: string[] = [];
  if (page.title) covered.push("title-tag");
  if (page.metaDescription) covered.push("meta-description");
  if (page.h1) covered.push("primary-h1");
  for (const heading of page.headings.slice(0, 8)) covered.push(heading);
  for (const schemaType of page.existingSchemaTypes) covered.push(`schema:${schemaType}`);

  const gaps: EntityGapItem[] = [];
  const headings: string[] = [];
  const primarySchema = classified.recommendedSchemaTypes[0] ?? "WebPage";

  if (!page.existingSchemaTypes.includes(primarySchema)) {
    gaps.push({
      entity: `${primarySchema} JSON-LD`,
      category: "schema",
      priority: "high",
      evidenceGap: `Page does not declare structured data matching classified type ${primarySchema}.`,
    });
  }
  if (!page.h1) {
    gaps.push({
      entity: "Primary H1 heading",
      category: "attribute",
      priority: "high",
      evidenceGap: "Input lacks an explicit H1 heading anchoring the main search intent.",
    });
    headings.push(deriveTopic(page));
  }
  if (!page.metaDescription) {
    gaps.push({
      entity: "Unique meta description",
      category: "attribute",
      priority: "medium",
      evidenceGap: "Input lacks an explicit meta description within the 160-character SERP budget.",
    });
  }
  if (page.headings.length < 2) {
    gaps.push({
      entity: "Structured section subheadings",
      category: "topic",
      priority: "medium",
      evidenceGap: "Fewer than two section headings supplied; clear H2 sections improve passage retrieval.",
    });
    headings.push("Overview and Key Details", "Frequently Asked Questions");
  }
  if (page.city && !`${page.bodyText} ${page.title ?? ""}`.toLowerCase().includes(page.city.toLowerCase())) {
    gaps.push({
      entity: `City context (${page.city})`,
      category: "local_signal",
      priority: "medium",
      evidenceGap: `City '${page.city}' is configured in metadata context but absent from visible copy.`,
    });
  }
  if (classified.pageType !== "faq" && !page.headings.join(" ").toLowerCase().includes("faq")) {
    gaps.push({
      entity: "Grounded FAQ block",
      category: "faq",
      priority: "low",
      evidenceGap: "Adding factual Q&A pairs helps generative engines cite concise answers directly.",
    });
  }

  return EntityGapResultSchema.parse({
    coveredEntities: Array.from(new Set(covered)).slice(0, 30),
    missingGaps: gaps.slice(0, 20),
    recommendedHeadings: Array.from(new Set(headings)).slice(0, 15),
  });
}

export function deterministicSynthesizeRag(input: SeoPageInput): RagSynthesisResult {
  const page = SeoPageInputSchema.parse(input);
  if (page.ragChunks.length === 0) {
    return RagSynthesisResultSchema.parse({
      answer: "Insufficient grounded context: no source chunks were supplied for synthesis.",
      citations: [],
      groundedOnly: true,
      missingInformation: ["At least one retrieved chunk with source URL is required."],
    });
  }

  const queryTokens = new Set((page.question || page.title || "").toLowerCase().match(WORD_RE) ?? []);
  const scored = page.ragChunks.map((chunk, index) => {
    const chunkTokens = new Set(chunk.content.toLowerCase().match(WORD_RE) ?? []);
    let overlap = queryTokens.size === 0 ? 1 : 0;
    for (const token of queryTokens) {
      if (chunkTokens.has(token)) overlap += 1;
    }
    return { chunk, overlap, index };
  });
  scored.sort((a, b) => b.overlap - a.overlap || a.index - b.index);

  const top = scored.slice(0, 3).map((item) => item.chunk);
  const citations: RagCitation[] = top.map((chunk) => ({
    chunkId: chunk.id,
    url: chunk.url,
    quoteExcerpt: truncateAtWordBoundary(chunk.content, 240),
  }));
  const answer = truncateAtWordBoundary(
    top.map((chunk) => truncateAtWordBoundary(chunk.content, 220)).join(" "),
    900,
  );

  return RagSynthesisResultSchema.parse({
    answer,
    citations,
    groundedOnly: true,
    missingInformation: [],
  });
}

function tryParseJson(raw: string): unknown | null {
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!stripped) return null;
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function toOwnModelTaskKind(task: SingleOfflineTaskName): TaskKind {
  switch (task) {
    case "metadata_generation":
    case "metadata_generation_bn":
      return "metadata_generation";
    case "schema_generation":
      return "schema_generation";
    case "rag_synthesis":
    case "page_classification":
    case "entity_gap_analysis":
      return "rag_synthesis";
  }
}

interface ExecutedStep<T> {
  output: T;
  provenance: ModelProvenance;
  modelId: string;
  latencyMs: number;
  fallbackReason?: string;
}

async function runSingleTypedTask<T>(
  task: SingleOfflineTaskName,
  page: NormalizedSeoPageInput,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  deterministicFn: () => T,
  mode: OfflineExecutionMode,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ExecutedStep<T>> {
  const started = Date.now();
  const useDeterministicOnly =
    mode === "deterministic" || getAiMode(env) === "deterministic" || !isCustomModelConfigured(env);

  if (useDeterministicOnly) {
    return {
      output: deterministicFn(),
      provenance: "deterministic-offline",
      modelId: "deterministic-offline",
      latencyMs: Date.now() - started,
    };
  }

  const settings = getCustomModelSettings(env);
  const prompt = JSON.stringify({
    task,
    knownSchemaTypes: KNOWN_SCHEMA_TYPE_LIST,
    page,
  });

  try {
    const generated = await runOwnModelTask({
      system:
        "Return strictly-typed JSON matching the requested schema. Never fabricate metrics, ratings, prices, or citations.",
      prompt,
      task: toOwnModelTaskKind(task),
      maxTokens: 1200,
      env,
    });

    if (generated.source !== "own-model") {
      return {
        output: deterministicFn(),
        provenance: "deterministic-offline",
        modelId: "deterministic-offline",
        latencyMs: Date.now() - started,
        fallbackReason: "own-model returned deterministic fallback",
      };
    }

    const parsedJson = tryParseJson(generated.text);
    const parsed = parsedJson ? schema.safeParse(parsedJson) : null;
    const mappedGateTask = toOwnModelTaskKind(task);
    const gate = gateOutput(mappedGateTask, generated.text, {
      prompt,
      brand: page.brand,
      language: page.targetLanguage,
    });

    if (parsed && parsed.success && gate.ok) {
      return {
        output: parsed.data,
        provenance: "own-model",
        modelId: settings.model || DEFAULT_OFFLINE_MODEL_ID,
        latencyMs: Date.now() - started,
      };
    }

    return {
      output: deterministicFn(),
      provenance: "deterministic-offline",
      modelId: "deterministic-offline",
      latencyMs: Date.now() - started,
      fallbackReason: !parsed || !parsed.success ? "own-model JSON failed strict Zod contract" : gate.failures[0],
    };
  } catch (err) {
    return {
      output: deterministicFn(),
      provenance: "deterministic-offline",
      modelId: "deterministic-offline",
      latencyMs: Date.now() - started,
      fallbackReason: truncateAtWordBoundary(err instanceof Error ? err.message : String(err), 280),
    };
  }
}

export async function runOfflineSeoTask(
  request: OfflineSeoRunRequest,
  env: NodeJS.ProcessEnv = process.env,
): Promise<TaskExecutionEnvelope | FullSeoBundle> {
  const parsedReq = OfflineSeoRunRequestSchema.parse(request);
  const page = parsedReq.input;

  if (parsedReq.task === "full") {
    const started = Date.now();
    const clsStep = await runSingleTypedTask(
      "page_classification",
      page,
      PageClassificationResultSchema,
      () => deterministicClassifyPage(page),
      parsedReq.mode,
      env,
    );
    const mdStep = await runSingleTypedTask(
      page.targetLanguage === "en" ? "metadata_generation" : "metadata_generation_bn",
      page,
      MetadataResultSchema,
      () => deterministicGenerateMetadata(page, page.targetLanguage),
      parsedReq.mode,
      env,
    );
    let mdBnStep: ExecutedStep<MetadataResult> | undefined;
    if (parsedReq.includeBanglaVariant && page.targetLanguage === "en") {
      mdBnStep = await runSingleTypedTask(
        "metadata_generation_bn",
        page,
        MetadataResultSchema,
        () => deterministicGenerateMetadata(page, "bn"),
        parsedReq.mode,
        env,
      );
    }
    const schemaStep = await runSingleTypedTask(
      "schema_generation",
      page,
      SchemaResultSchema,
      () => deterministicGenerateSchema(page, clsStep.output),
      parsedReq.mode,
      env,
    );
    const gapStep = await runSingleTypedTask(
      "entity_gap_analysis",
      page,
      EntityGapResultSchema,
      () => deterministicAnalyzeEntityGaps(page, clsStep.output),
      parsedReq.mode,
      env,
    );
    let ragStep: ExecutedStep<RagSynthesisResult> | undefined;
    if (page.ragChunks.length > 0) {
      ragStep = await runSingleTypedTask(
        "rag_synthesis",
        page,
        RagSynthesisResultSchema,
        () => deterministicSynthesizeRag(page),
        parsedReq.mode,
        env,
      );
    }

    const coreSteps = [clsStep, mdStep, schemaStep, gapStep];
    const anyOwnModel = coreSteps.some((step) => step.provenance === "own-model");
    const firstFallback = coreSteps.find((step) => step.fallbackReason)?.fallbackReason;
    const modelId =
      coreSteps.find((step) => step.provenance === "own-model")?.modelId ?? "deterministic-offline";

    return FullSeoBundleSchema.parse({
      inputUrl: page.url,
      targetLanguage: page.targetLanguage,
      classification: clsStep.output,
      metadata: mdStep.output,
      ...(mdBnStep ? { metadataBn: mdBnStep.output } : {}),
      schemaMarkup: schemaStep.output,
      entityGaps: gapStep.output,
      ...(ragStep ? { ragSynthesis: ragStep.output } : {}),
      meta: {
        modelId,
        provenance: anyOwnModel ? "own-model" : "deterministic-offline",
        offlineCapable: true,
        latencyMs: Date.now() - started,
        ...(firstFallback ? { fallbackReason: firstFallback } : {}),
      },
    });
  }

  let step: ExecutedStep<TaskOutputUnion>;
  switch (parsedReq.task) {
    case "metadata_generation":
      step = await runSingleTypedTask(
        "metadata_generation",
        page,
        MetadataResultSchema,
        () => deterministicGenerateMetadata(page, page.targetLanguage),
        parsedReq.mode,
        env,
      );
      break;
    case "metadata_generation_bn":
      step = await runSingleTypedTask(
        "metadata_generation_bn",
        page,
        MetadataResultSchema,
        () => deterministicGenerateMetadata(page, page.targetLanguage === "bn-Latn" ? "bn-Latn" : "bn"),
        parsedReq.mode,
        env,
      );
      break;
    case "schema_generation":
      step = await runSingleTypedTask(
        "schema_generation",
        page,
        SchemaResultSchema,
        () => deterministicGenerateSchema(page),
        parsedReq.mode,
        env,
      );
      break;
    case "page_classification":
      step = await runSingleTypedTask(
        "page_classification",
        page,
        PageClassificationResultSchema,
        () => deterministicClassifyPage(page),
        parsedReq.mode,
        env,
      );
      break;
    case "entity_gap_analysis":
      step = await runSingleTypedTask(
        "entity_gap_analysis",
        page,
        EntityGapResultSchema,
        () => deterministicAnalyzeEntityGaps(page),
        parsedReq.mode,
        env,
      );
      break;
    case "rag_synthesis":
      step = await runSingleTypedTask(
        "rag_synthesis",
        page,
        RagSynthesisResultSchema,
        () => deterministicSynthesizeRag(page),
        parsedReq.mode,
        env,
      );
      break;
  }

  return TaskExecutionEnvelopeSchema.parse({
    task: parsedReq.task,
    output: step.output,
    meta: {
      modelId: step.modelId,
      provenance: step.provenance,
      offlineCapable: true,
      latencyMs: step.latencyMs,
      ...(step.fallbackReason ? { fallbackReason: step.fallbackReason } : {}),
    },
  });
}
