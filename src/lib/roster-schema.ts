import { z } from "zod";

/** Normalized client categories (the source roster had 21 spellings). */
export const ROSTER_CATEGORIES = [
  "Full Flag Brand",
  "Soft Brand",
  "Independent",
  "Restaurant",
  "Venue",
  "E-commerce",
  "Other",
] as const;

export type RosterCategory = (typeof ROSTER_CATEGORIES)[number];

export const rosterCategorySchema = z.enum(ROSTER_CATEGORIES);

const CATEGORY_ALIASES: Record<string, RosterCategory> = {
  "full flag brand": "Full Flag Brand",
  branded: "Full Flag Brand",
  "hilton brand": "Full Flag Brand",
  "seo/geo - full flag brand": "Full Flag Brand",
  "soft brand": "Soft Brand",
  "soft brand.com": "Soft Brand",
  "soft vanity": "Soft Brand",
  independent: "Independent",
  "smb independent": "Independent",
  "large independent": "Independent",
  "smb independent 2026": "Independent",
  "vanity site": "Independent",
  restaurant: "Restaurant",
  venue: "Venue",
  "e-commerce": "E-commerce",
  "e-commerce (blends)": "E-commerce",
  "": "Other",
  other: "Other",
  marketing: "Other",
  managemnet: "Other",
  health: "Other",
};

export function normalizeCategory(raw: string | null | undefined): RosterCategory {
  const key = (raw ?? "").trim().toLowerCase();
  const match = CATEGORY_ALIASES[key];
  if (!match) throw new Error(`Unknown roster category: ${JSON.stringify(raw)}`);
  return match;
}

export const rosterEntrySchema = z.object({
  name: z.string().trim().min(1),
  url: z.string().trim().default(""),
  brand: z.string().trim().default(""),
  city: z.string().trim().default(""),
  state: z.string().trim().default(""),
  propertyType: z.string().trim().optional().default(""),
  category: rosterCategorySchema,
  projectType: z.string().trim().optional().default(""),
  status: z.string().trim().optional().default(""),
  managementGroup: z.string().trim().optional().default(""),
  managementCompany: z.string().trim().optional().default(""),
  slidesUrl: z.string().trim().optional().default(""),
  backlinkSlidesUrl: z.string().trim().optional().default(""),
  notes: z.string().trim().optional().default(""),
  platforms: z.array(z.string()).optional().default([]),
});

export const rosterSchema = z.array(rosterEntrySchema);
export type RosterEntry = z.infer<typeof rosterEntrySchema>;
