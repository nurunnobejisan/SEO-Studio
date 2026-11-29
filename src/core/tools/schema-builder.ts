import { z } from "zod";
import {
  buildBreadcrumbSchema,
  buildFAQPageSchema,
  buildLocalBusinessSchema,
} from "../../../schemas/index.ts";

export type SchemaTemplateType = "Hotel" | "FAQPage" | "BreadcrumbList";

export const RICH_RESULTS_TEST_URL = "https://search.google.com/test/rich-results";

const ISO_TIME_REGEX =
  /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;

export function isValidAbsoluteUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidE164ishPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (!/^\+?[1-9][\d\s().-]{6,20}$/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

const optionalAbsoluteUrl = z
  .string()
  .trim()
  .refine((v) => v === "" || isValidAbsoluteUrl(v), {
    message: "Must be an absolute http(s):// URL",
  });

const requiredAbsoluteUrl = z
  .string()
  .trim()
  .min(1, "URL is required")
  .refine((v) => isValidAbsoluteUrl(v), {
    message: "Must be an absolute http(s):// URL",
  });

const optionalIsoTime = z
  .string()
  .trim()
  .refine((v) => v === "" || ISO_TIME_REGEX.test(v), {
    message: "Use ISO 24-hour time (e.g. 15:00 or 11:00:00)",
  });

export const hotelSchemaZod = z
  .object({
    name: z.string().trim().min(1, "Hotel name is required"),
    url: requiredAbsoluteUrl,
    image: z.array(optionalAbsoluteUrl).default([]),
    telephone: z
      .string()
      .trim()
      .refine((v) => isValidE164ishPhone(v), {
        message: "Use an E.164-formatted phone (e.g. +1-503-555-0199)",
      })
      .default(""),
    address: z
      .object({
        streetAddress: z.string().trim().default(""),
        addressLocality: z.string().trim().default(""),
        addressRegion: z.string().trim().default(""),
        postalCode: z.string().trim().default(""),
        addressCountry: z.string().trim().default(""),
      })
      .default({}),
    geo: z
      .object({
        latitude: z.string().trim().default(""),
        longitude: z.string().trim().default(""),
      })
      .default({}),
    priceRange: z.string().trim().default(""),
    starRating: z.string().trim().default(""),
    amenityFeature: z.array(z.string().trim()).default([]),
    checkinTime: optionalIsoTime.default(""),
    checkoutTime: optionalIsoTime.default(""),
    sameAs: z.array(optionalAbsoluteUrl).default([]),
  })
  .superRefine((val, ctx) => {
    const hasLat = val.geo.latitude.length > 0;
    const hasLng = val.geo.longitude.length > 0;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["geo"],
        message: "Provide both latitude and longitude together",
      });
    } else if (hasLat && hasLng) {
      const lat = Number(val.geo.latitude);
      const lng = Number(val.geo.longitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["geo", "latitude"],
          message: "Latitude must be between -90 and 90",
        });
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["geo", "longitude"],
          message: "Longitude must be between -180 and 180",
        });
      }
    }

    if (val.starRating) {
      const rating = Number(val.starRating);
      if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["starRating"],
          message: "Star rating must be between 1 and 5",
        });
      }
    }
  });

export const faqPageSchemaZod = z.object({
  url: optionalAbsoluteUrl.default(""),
  items: z
    .array(
      z.object({
        question: z.string().trim().min(1, "Question is required"),
        answer: z.string().trim().min(1, "Answer is required"),
      })
    )
    .min(1, "Add at least one Q&A row"),
});

export const breadcrumbListSchemaZod = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Label is required"),
        url: requiredAbsoluteUrl,
      })
    )
    .min(1, "Add at least one breadcrumb item"),
});

export type HotelFormInput = z.infer<typeof hotelSchemaZod>;
export type FaqPageFormInput = z.infer<typeof faqPageSchemaZod>;
export type BreadcrumbFormInput = z.infer<typeof breadcrumbListSchemaZod>;

export interface SchemaBuildSuccess {
  ok: true;
  jsonObject: Record<string, unknown>;
  prettyJson: string;
  scriptTag: string;
  errors: Record<string, string>;
}

export interface SchemaBuildError {
  ok: false;
  jsonObject: null;
  prettyJson: "";
  scriptTag: "";
  errors: Record<string, string>;
}

export type SchemaBuildResult = SchemaBuildSuccess | SchemaBuildError;

/**
 * Prefills ONLY factual identity fields from the active property (`name`, `url`, `city`, `state`).
 * Grounding rule: never auto-fill amenities, star ratings, prices, phone, geo, or check-in times.
 */
export function createHotelFormDefaults(activeProperty?: {
  name?: string;
  url?: string;
  city?: string;
  state?: string;
}): HotelFormInput {
  return {
    name: activeProperty?.name?.trim() ?? "",
    url: activeProperty?.url?.trim() ?? "",
    image: [],
    telephone: "",
    address: {
      streetAddress: "",
      addressLocality: activeProperty?.city?.trim() ?? "",
      addressRegion: activeProperty?.state?.trim() ?? "",
      postalCode: "",
      addressCountry: "",
    },
    geo: {
      latitude: "",
      longitude: "",
    },
    priceRange: "",
    starRating: "",
    amenityFeature: [],
    checkinTime: "",
    checkoutTime: "",
    sameAs: [],
  };
}

function serializeJsonLd(obj: Record<string, unknown>): {
  prettyJson: string;
  scriptTag: string;
} {
  const prettyJson = JSON.stringify(obj, null, 2).replace(/<\/script>/gi, "<\\/script>");
  return {
    prettyJson,
    scriptTag: `<script type="application/ld+json">\n${prettyJson}\n</script>`,
  };
}

function zodErrorsToMap(error: z.ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!map[key]) {
      map[key] = issue.message;
    }
  }
  return map;
}

export function buildHotelJsonLd(input: HotelFormInput): SchemaBuildResult {
  const parsed = hotelSchemaZod.safeParse(input);
  if (!parsed.success) {
    return { ok: false, jsonObject: null, prettyJson: "", scriptTag: "", errors: zodErrorsToMap(parsed.error) };
  }

  const data = parsed.data;
  const images = data.image.map((u) => u.trim()).filter(Boolean);
  const amenities = data.amenityFeature.map((a) => a.trim()).filter(Boolean);
  const sameAs = data.sameAs.map((u) => u.trim()).filter(Boolean);

  const hasAddress = Boolean(
    data.address.streetAddress ||
      data.address.addressLocality ||
      data.address.addressRegion ||
      data.address.postalCode ||
      data.address.addressCountry
  );

  const base = buildLocalBusinessSchema({
    type: "Hotel",
    name: data.name,
    url: data.url,
    image: images.length > 0 ? images : undefined,
    telephone: data.telephone || undefined,
    priceRange: data.priceRange || undefined,
    address: hasAddress
      ? {
          streetAddress: data.address.streetAddress || undefined,
          addressLocality: data.address.addressLocality || undefined,
          addressRegion: data.address.addressRegion || undefined,
          postalCode: data.address.postalCode || undefined,
          addressCountry: data.address.addressCountry || "US",
        }
      : undefined,
    geo:
      data.geo.latitude && data.geo.longitude
        ? {
            latitude: Number(data.geo.latitude),
            longitude: Number(data.geo.longitude),
          }
        : undefined,
    starRating: data.starRating ? Number(data.starRating) : undefined,
    amenities: amenities.length > 0 ? amenities : undefined,
  });

  const jsonObject: Record<string, unknown> = {
    "@context": "https://schema.org",
    ...base,
    ...(data.checkinTime ? { checkinTime: data.checkinTime } : {}),
    ...(data.checkoutTime ? { checkoutTime: data.checkoutTime } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  const { prettyJson, scriptTag } = serializeJsonLd(jsonObject);
  return { ok: true, jsonObject, prettyJson, scriptTag, errors: {} };
}

export function buildFaqPageJsonLd(input: FaqPageFormInput): SchemaBuildResult {
  const parsed = faqPageSchemaZod.safeParse(input);
  if (!parsed.success) {
    return { ok: false, jsonObject: null, prettyJson: "", scriptTag: "", errors: zodErrorsToMap(parsed.error) };
  }

  const base = buildFAQPageSchema({
    url: parsed.data.url || undefined,
    items: parsed.data.items,
  });
  const jsonObject: Record<string, unknown> = {
    "@context": "https://schema.org",
    ...base,
  };
  const { prettyJson, scriptTag } = serializeJsonLd(jsonObject);
  return { ok: true, jsonObject, prettyJson, scriptTag, errors: {} };
}

export function buildBreadcrumbListJsonLd(input: BreadcrumbFormInput): SchemaBuildResult {
  const parsed = breadcrumbListSchemaZod.safeParse(input);
  if (!parsed.success) {
    return { ok: false, jsonObject: null, prettyJson: "", scriptTag: "", errors: zodErrorsToMap(parsed.error) };
  }

  const base = buildBreadcrumbSchema({
    items: parsed.data.items,
  });
  const jsonObject: Record<string, unknown> = {
    "@context": "https://schema.org",
    ...base,
  };
  const { prettyJson, scriptTag } = serializeJsonLd(jsonObject);
  return { ok: true, jsonObject, prettyJson, scriptTag, errors: {} };
}
