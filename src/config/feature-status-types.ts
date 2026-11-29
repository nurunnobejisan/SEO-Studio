export type FeatureStatus = "live" | "beta" | "coming_soon" | "labs";

export interface FeatureRegistryMetadata {
  id: string;
  label: string;
  description: string;
  status: FeatureStatus;
  /** Default UI fallback before/if a live health check returns false. */
  fallbackStatus?: Exclude<FeatureStatus, "live">;
  href?: string;
}

export interface EvaluatedFeatureStatus {
  id: string;
  label: string;
  description: string;
  declaredStatus: FeatureStatus;
  effectiveStatus: FeatureStatus;
  healthy: boolean;
  hasHealthCheck: boolean;
  href?: string;
  reason?: string;
}

export const FEATURE_STATUS_CATALOG: readonly FeatureRegistryMetadata[] = [
  {
    id: "full-audit",
    label: "Full Website Audit",
    description: "Measured HTML crawl, pixel budgets, heading hierarchy, image alt audit, and schema checks.",
    status: "live",
    href: "/audit",
  },
  {
    id: "free-seo-tools",
    label: "Free SEO Micro-Tools",
    description: "Deterministic SERP pixel checker, schema JSON-LD builder, copy counter, and redirect checker.",
    status: "live",
    href: "/tools",
  },
  {
    id: "strategy-matrix",
    label: "78-Keyword Strategy Matrix",
    description: "Deterministic quota allocator and vertical strategy presets across 6 hospitality/pack tiers.",
    status: "live",
    href: "/strategy-matrix",
  },
  {
    id: "ai-engine",
    label: "AI Drafting Engine",
    description: "Configured LLM provider routing for grounded rewrite suggestions and GEO drafts.",
    status: "live",
    fallbackStatus: "beta",
    href: "/ai-training",
  },
  {
    id: "fine-tuned-adapter",
    label: "Fine-Tuned SFT Adapter",
    description: "Promoted QLoRA/custom model routing when adapter mode is on/canary and model registry is ready.",
    status: "live",
    fallbackStatus: "coming_soon",
    href: "/architecture",
  },
  {
    id: "gsc-integration",
    label: "Google Search Console & Workspace",
    description: "Live GSC analytics and Google Docs/Sheets/Slides export integration.",
    status: "live",
    fallbackStatus: "beta",
    href: "/gsc",
  },
  {
    id: "durable-storage",
    label: "Multi-Tenant Supabase Persistence",
    description: "Tenant-isolated Postgres & RLS storage for runs, properties, and audit snapshots.",
    status: "live",
    fallbackStatus: "beta",
    href: "/platform",
  },
  {
    id: "ai-visibility-geo",
    label: "External AI Citation Tracking",
    description: "On-page GEO heuristics are live; third-party engine citations require a licensed VisibilitySuite import.",
    status: "beta",
    href: "/geo",
  },
  {
    id: "cms-autofix",
    label: "CMS Auto-Fix & Self-Healing",
    description: "Reviewable patch plans for WordPress, Shopify, Webflow, and static HTML.",
    status: "beta",
    href: "/platform/healing",
  },
  {
    id: "outcome-attribution",
    label: "Outcome & DiD Impact Telemetry",
    description: "Measured pre/post GSC click and Difference-in-Differences outcome attribution.",
    status: "coming_soon",
    href: "/platform",
  },
  {
    id: "developer-labs",
    label: "Developer Architecture & Link Labs",
    description: "Internal sandbox for architecture diagrams and offline link analysis.",
    status: "labs",
    href: "/labs",
  },
] as const;

export const DEFAULT_FEATURE_STATUS_BY_ID: Record<string, EvaluatedFeatureStatus> = Object.fromEntries(
  FEATURE_STATUS_CATALOG.map((item) => {
    // Never mark a health-gated capability as "live" statically before its runtime check succeeds.
    const conservativeStatus: FeatureStatus =
      item.status === "live" && item.fallbackStatus ? item.fallbackStatus : item.status;
    return [
      item.id,
      {
        id: item.id,
        label: item.label,
        description: item.description,
        declaredStatus: item.status,
        effectiveStatus: conservativeStatus,
        healthy: conservativeStatus === "live",
        hasHealthCheck: Boolean(item.fallbackStatus),
        href: item.href,
      },
    ];
  })
);

export const FEATURE_STATUS_PRESENTATION: Record<
  FeatureStatus,
  { label: string; variant: "success" | "notice" | "warning" | "brand" }
> = {
  live: { label: "Live", variant: "success" },
  beta: { label: "Beta", variant: "notice" },
  coming_soon: { label: "Coming soon", variant: "warning" },
  labs: { label: "Labs", variant: "brand" },
};
