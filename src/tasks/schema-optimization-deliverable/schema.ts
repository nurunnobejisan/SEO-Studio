import { z } from "zod";
import { propertySchema } from "@/lib/schemas";

export const schemaPageSchema = z.object({
  heading: z.string().min(1),
  pageLabel: z.string().min(1),
  url: z.string().url(),
  jsonLdScript: z.string().min(1),
});

export const crawlSummaryRowSchema = z.object({
  url: z.string().url(),
  status: z.enum(["crawled", "blocked", "skipped", "not-fetched"]),
  selectedTypes: z.array(z.string().min(1)).min(1),
  reason: z.string().min(1),
});

export const schemaOptimizationDeliverableSchema = z.object({
  brandName: z.string().min(1),
  primaryUrl: z.string().url(),
  crawlSummary: z.array(crawlSummaryRowSchema).min(1),
  definition: z.object({
    intro: z.string().min(1),
    points: z.array(z.object({
      title: z.string().min(1),
      body: z.string().min(1),
    })).length(3),
  }),
  pages: z.array(schemaPageSchema).min(1),
  implementationChecklist: z.array(z.string().min(1)).min(3),
  verifyItems: z.array(z.string()).default([]),
});

export type SchemaOptimizationPage = z.infer<typeof schemaPageSchema>;
export type SchemaOptimizationDeliverable = z.infer<typeof schemaOptimizationDeliverableSchema>;

export const schemaOptimizationInputSchema = z.object({
  propertyId: z.string().uuid().optional(),
  crawlRunId: z.string().uuid().optional(),
  property: propertySchema.pick({
    name: true,
    brand: true,
    url: true,
    city: true,
    state: true,
    notes: true,
  }),
  targetUrl: z.string().url().optional(),
  supplementary: z.object({
    subpageUrls: z.array(z.string().url()).optional(),
    businessCategory: z.string().optional(),
    address: z.string().optional(),
    phone: z.string().optional(),
    hours: z.string().optional(),
    pricingOrOffers: z.string().optional(),
    socialUrls: z.array(z.string().url()).optional(),
    logoOrImageUrls: z.array(z.string().url()).optional(),
    existingJsonLdOrNotes: z.string().optional(),
  }).optional(),
  // Optional crawled pages to ground discovery (from site-crawl)
  crawledPages: z.array(z.object({
    url: z.string().url(),
    title: z.string().nullable().optional(),
    metaDescription: z.string().nullable().optional(),
    h1: z.string().optional(),
    jsonLd: z.array(z.string()).optional(),
  })).optional(),
});

export type SchemaOptimizationInput = z.infer<typeof schemaOptimizationInputSchema>;
