/**
 * Static, illustrative pricing copy for the public /pricing page (issue #29).
 *
 * Nothing here is a live commercial offer: there is no checkout, billing key,
 * promotional pricing or entitlement behind these values. Keeping the copy in
 * one typed module lets tests assert the exact rendered tiers and example labels.
 */

export interface PricingTier {
  id: string;
  name: string;
  amount: string;
  period: string;
  summary: string;
  features: readonly string[];
}

export const ILLUSTRATIVE_PRICING_LABEL =
  "Example only — not a live offer / no checkout";

export const PRICING_TIERS: readonly PricingTier[] = [
  {
    id: "starter",
    name: "Starter",
    amount: "$19",
    period: "per month (example)",
    summary: "A small workspace for trying the audit workflow.",
    features: ["1 workspace", "On-page audits", "CSV export"],
  },
  {
    id: "studio",
    name: "Studio",
    amount: "$79",
    period: "per month (example)",
    summary: "For teams that review pages together.",
    features: ["5 workspaces", "GEO readiness checks", "PDF and PPTX exports"],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    amount: "$249",
    period: "per month (example)",
    summary: "For teams with an approval workflow.",
    features: ["Unlimited workspaces", "Operator approvals", "Shared review history"],
  },
];
