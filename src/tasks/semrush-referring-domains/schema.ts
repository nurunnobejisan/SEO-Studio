import { z } from "zod";

export const semrushReferringDomainsInputSchema = z.object({
  propertyId: z.string().uuid().optional(),
  property: z.object({
    name: z.string().min(1),
    brand: z.string().default("Independent"),
    city: z.string().default(""),
    state: z.string().default(""),
    url: z.string().url().optional(),
  }),
  ascoreThreshold: z.number().min(0).max(100).default(6),
  checkValidity: z.boolean().default(true),
  files: z.array(z.object({ name: z.string().min(1), contentBase64: z.string().min(1) })).min(1),
});

export type SemrushReferringDomainsInput = z.infer<typeof semrushReferringDomainsInputSchema>;
