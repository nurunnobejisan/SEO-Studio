import {
  LayoutDashboard,
  Sparkles,
  Globe2,
  Search,
  Settings2,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavSectionId =
  | "overview"
  | "research"
  | "visibility"
  | "my-site"
  | "ai-tools"
  | "settings";

export interface NavItem {
  label: string;
  href: string;
  badge?: string;
  devOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export interface NavSection {
  id: NavSectionId;
  label: string;
  icon: LucideIcon;
  href: string;
  groups: NavGroup[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    href: "/dashboard",
    groups: [
      {
        label: "Workspace",
        items: [{ label: "Dashboard", href: "/dashboard" }],
      },
    ],
  },
  {
    id: "research",
    label: "Research",
    icon: Search,
    href: "/research/keywords",
    groups: [
      {
        label: "Search intelligence",
        items: [
          { label: "Keyword Research", href: "/research/keywords" },
          { label: "Domain Overview", href: "/research/domain-overview" },
          { label: "Backlinks", href: "/research/backlinks" },
        ],
      },
    ],
  },
  {
    id: "visibility",
    label: "AI Visibility",
    icon: Sparkles,
    href: "/ai-visibility/prompt-research",
    groups: [
      {
        label: "AI search",
        items: [
          { label: "Prompt Research", href: "/ai-visibility/prompt-research" },
          { label: "Prompt Explorer", href: "/ai-visibility/prompt-explorer" },
          { label: "Prompt Tracking", href: "/ai-visibility/prompt-tracking" },
        ],
      },
    ],
  },
  {
    id: "my-site",
    label: "My Site",
    icon: Globe2,
    href: "/my-site/site-audit",
    groups: [
      {
        label: "Search performance",
        items: [
          { label: "GSC Insights", href: "/my-site/gsc-insights" },
          { label: "Rank Tracking", href: "/my-site/rank-tracking" },
          { label: "Local SEO", href: "/my-site/local-seo" },
          { label: "Saved Keywords", href: "/my-site/saved-keywords" },
          { label: "Site Audit", href: "/my-site/site-audit" },
        ],
      },
    ],
  },
  {
    id: "ai-tools",
    label: "AI Tools",
    icon: Settings2,
    href: "/ai-tools/reports",
    groups: [
      {
        label: "Workflows",
        items: [
          { label: "Reports", href: "/ai-tools/reports" },
          { label: "Context", href: "/ai-tools/context" },
          { label: "Agent Setup", href: "/ai-tools/agent-setup" },
        ],
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    href: "/settings/keys",
    groups: [
      {
        label: "Your workspace",
        items: [
          { label: "BYOK Keys & Backup", href: "/settings/keys" },
          { label: "AI Training Rules", href: "/settings/ai-training" },
          { label: "Property Profile", href: "/settings/property" },
        ],
      },
    ],
  },
];

export function resolveSectionFromPath(pathname: string): NavSectionId {
  if (pathname.startsWith("/research") || pathname.startsWith("/keywords")) return "research";
  if (pathname.startsWith("/ai-visibility") || pathname.startsWith("/geo")) return "visibility";
  if (pathname.startsWith("/my-site") || pathname.startsWith("/audit") || pathname.startsWith("/search-console")) return "my-site";
  if (pathname.startsWith("/ai-tools") || pathname.startsWith("/reports") || pathname.startsWith("/tasks")) return "ai-tools";
  if (pathname.startsWith("/settings") || pathname.startsWith("/platform") || pathname.startsWith("/operator") || pathname.startsWith("/labs")) return "settings";
  return "overview";
}

export interface BreadcrumbTrailItem {
  label: string;
  href?: string;
}

const ROUTE_BREADCRUMBS: Record<string, BreadcrumbTrailItem[]> = {
  "/": [{ label: "Dashboard" }],
  "/dashboard": [{ label: "Dashboard" }],
  "/research/keywords": [{ label: "Research", href: "/research/keywords" }, { label: "Keyword Research" }],
  "/research/domain-overview": [{ label: "Research", href: "/research/keywords" }, { label: "Domain Overview" }],
  "/research/backlinks": [{ label: "Research", href: "/research/keywords" }, { label: "Backlinks" }],
  "/ai-visibility/prompt-research": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Research" }],
  "/ai-visibility/prompt-explorer": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Explorer" }],
  "/ai-visibility/prompt-tracking": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Tracking" }],
  "/my-site/gsc-insights": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "GSC Insights" }],
  "/my-site/rank-tracking": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Rank Tracking" }],
  "/my-site/local-seo": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Local SEO" }],
  "/my-site/saved-keywords": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Saved Keywords" }],
  "/my-site/site-audit": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Site Audit" }],
  "/ai-tools/reports": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Reports" }],
  "/ai-tools/context": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Project Context" }],
  "/ai-tools/agent-setup": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Agent Setup" }],
  "/settings/keys": [{ label: "Settings", href: "/settings/keys" }, { label: "BYOK Keys & Backup" }],
  "/audit": [{ label: "Website Audit", href: "/audit" }, { label: "Overview" }],
  "/audit/issues": [{ label: "Website Audit", href: "/audit" }, { label: "Issue Report" }],
  "/audit/pages": [{ label: "Website Audit", href: "/audit" }, { label: "Crawled Pages" }],
  "/audit/headings": [{ label: "Website Audit", href: "/audit" }, { label: "Headings" }],
  "/audit/images": [{ label: "Website Audit", href: "/audit" }, { label: "Images" }],
  "/audit/duplicate-content": [{ label: "Website Audit", href: "/audit" }, { label: "Duplicate Content" }],
  "/audit/sitemap": [{ label: "Website Audit", href: "/audit" }, { label: "XML Sitemap" }],
  "/search-console": [{ label: "Website Audit", href: "/audit" }, { label: "Search Console" }],
  "/keywords": [{ label: "Keywords", href: "/keywords" }, { label: "Keyword Research" }],
  "/keywords/matrix": [{ label: "Keywords", href: "/keywords" }, { label: "Keyword Matrix" }],
  "/content": [{ label: "Keywords", href: "/keywords" }, { label: "Content Studio" }],
  "/geo": [{ label: "AI & GEO", href: "/geo" }, { label: "Readiness Radar" }],
  "/geo/search-everywhere": [{ label: "AI & GEO", href: "/geo" }, { label: "Search Everywhere" }],
  "/geo/visibility": [{ label: "AI & GEO", href: "/geo" }, { label: "AI Visibility" }],
  "/geo/compset": [{ label: "AI & GEO", href: "/geo" }, { label: "Local Comp-Set" }],
  "/tasks": [{ label: "Tasks" }],
  "/reports": [{ label: "Reports" }],
  "/reports/history": [{ label: "Reports", href: "/reports" }, { label: "Run History" }],
  "/settings/ai-training": [{ label: "Settings", href: "/settings/ai-training" }, { label: "AI Training" }],
  "/settings/property": [{ label: "Settings", href: "/settings/ai-training" }, { label: "Property Profile" }],
  "/platform": [{ label: "Settings", href: "/settings/ai-training" }, { label: "Operator Console" }],
  "/operator": [{ label: "Settings", href: "/settings/ai-training" }, { label: "Operator Loop" }],
  "/labs": [{ label: "Settings", href: "/settings/ai-training" }, { label: "Sandbox" }],
  "/tools/meta-tags": [{ label: "Free Tools" }, { label: "Meta Tag Generator" }],
  "/tools/text-counter": [{ label: "Free Tools" }, { label: "Text / Keyword Counter" }],
  "/tools/quick-audit": [{ label: "Free Tools" }, { label: "Basic On-Page Audit" }],
  "/tools/schema": [{ label: "Free Tools" }, { label: "Schema (JSON-LD) Builder" }],
};

export function resolveBreadcrumbs(pathname: string): BreadcrumbTrailItem[] {
  if (ROUTE_BREADCRUMBS[pathname]) return ROUTE_BREADCRUMBS[pathname];
  if (pathname.startsWith("/reports/")) {
    const slug = pathname.replace("/reports/", "").toUpperCase();
    return [{ label: "Reports", href: "/reports" }, { label: slug }];
  }
  return [{ label: "Workspace" }];
}
