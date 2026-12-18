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
    href: "/",
    groups: [
      {
        label: "Workspace",
        items: [
          { label: "Overview Dashboard", href: "/" },
          { label: "SEO Studio Dashboard", href: "/overview" },
          { label: "Daily Session", href: "/daily-session" },
          { label: "SEO Studio Tasks", href: "/tasks", badge: "Sync" },
        ],
      },
      {
        label: "Hospitality 26-Deliverable Suite",
        items: [
          { label: "Fleet Command Center", href: "/dashboard", badge: "26" },
          { label: "Universal Data Ingest", href: "/ingest" },
          { label: "Kickoff Discovery (#1)", href: "/kickoff" },
          { label: "On-Page SEO (#3-#11)", href: "/on-page" },
          { label: "Technical SEO (#12-#16)", href: "/technical" },
          { label: "Off-Page & PR (#17-#22)", href: "/off-page" },
          { label: "Local Citations (#23)", href: "/local" },
          { label: "Flagship Report Center", href: "/reports", badge: "7 Decks" },
        ],
      },
      {
        label: "Free Tools",
        items: [
          { label: "Meta Tag Generator", href: "/tools/meta-tags" },
          { label: "Text / Keyword Counter", href: "/tools/text-counter" },
          { label: "Basic On-Page Audit", href: "/tools/quick-audit" },
          { label: "Schema (JSON-LD) Builder", href: "/tools/schema" },
        ],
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
        label: "Keyword & Market Research",
        items: [
          { label: "Keyword Research", href: "/research/keywords" },
          { label: "Domain Overview", href: "/research/domain-overview" },
          { label: "Link Graph", href: "/research/backlinks" },
        ],
      },
      {
        label: "SEO Studio Research",
        items: [
          { label: "Keyword Research", href: "/keywords" },
          { label: "Keyword Matrix", href: "/keywords/matrix" },
          { label: "Content Studio", href: "/content" },
          { label: "Strategy Matrix", href: "/strategy-matrix" },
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
        label: "AI Search & GEO",
        items: [
          { label: "Prompt Research", href: "/ai-visibility/prompt-research" },
          { label: "Prompt Explorer", href: "/ai-visibility/prompt-explorer" },
          { label: "Prompt Tracking", href: "/ai-visibility/prompt-tracking" },
        ],
      },
      {
        label: "SEO Studio GEO",
        items: [
          { label: "Search Everywhere (5-Pillar)", href: "/geo/search-everywhere" },
          { label: "AI & GEO Radar", href: "/geo" },
          { label: "AI Visibility", href: "/geo/visibility" },
          { label: "Local Comp-Set", href: "/geo/compset" },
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
        label: "Search Performance",
        items: [
          { label: "Search Console (CSV)", href: "/my-site/gsc-insights" },
          { label: "Local SEO", href: "/my-site/local-seo" },
          { label: "Saved Keywords", href: "/my-site/saved-keywords" },
          { label: "Site Audit", href: "/my-site/site-audit" },
        ],
      },
      {
        label: "SEO Studio Audits",
        items: [
          { label: "Audit Overview", href: "/audit" },
          { label: "Issue Report", href: "/audit/issues" },
          { label: "Crawled Pages", href: "/audit/pages" },
          { label: "Headings (H1–H6)", href: "/audit/headings" },
          { label: "Images & Alt Text", href: "/audit/images" },
          { label: "Duplicate Content", href: "/audit/duplicate-content" },
          { label: "XML Sitemap", href: "/audit/sitemap" },
          { label: "Search Console", href: "/search-console" },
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
        label: "Workspace",
        items: [
          { label: "Agency Reports", href: "/ai-tools/reports" },
          { label: "Context", href: "/ai-tools/context" },
          { label: "Agent Setup", href: "/ai-tools/agent-setup" },
        ],
      },
      {
        label: "SEO Studio Deliverables",
        items: [
          { label: "All Deliverables", href: "/reports" },
          { label: "Pitch Deck (PDF)", href: "/reports/deck" },
          { label: "Visibility Deck (PPTX)", href: "/reports/pptx" },
          { label: "Executive Memo", href: "/reports/memo" },
          { label: "Client Email", href: "/reports/email" },
          { label: "Run History", href: "/reports/history" },
        ],
      },
      {
        label: "SEO Studio Tasks",
        items: [
          { label: "All Ready Tasks", href: "/tasks" },
          { label: "On Page", href: "/tasks?section=On+Page" },
          { label: "Technical", href: "/tasks?section=Technical" },
          { label: "Off Page", href: "/tasks?section=Off+Page" },
          { label: "Local", href: "/tasks?section=Local" },
          { label: "Reporting", href: "/tasks?section=Reporting" },
        ],
      },
      {
        label: "Templates",
        items: [{ label: "Templates Catalog", href: "/templates" }],
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    href: "/settings/ai",
    groups: [
      {
        label: "Workspace Settings",
        items: [
          { label: "AI Settings", href: "/settings/ai" },
          { label: "AI Training Rules", href: "/settings/ai-training" },
          { label: "Property Profile", href: "/settings/property" },
        ],
      },
      {
        label: "Operations & Tools",
        items: [
          { label: "Operator Console", href: "/platform" },
          { label: "Operator Loop", href: "/operator" },
          { label: "Chrome Extension", href: "/extension" },
          { label: "Diagnostic Sandbox", href: "/labs", devOnly: true },
        ],
      },
    ],
  },
];

export function resolveSectionFromPath(pathname: string): NavSectionId {
  if (
    pathname === "/overview" ||
    pathname === "/dashboard" ||
    pathname.startsWith("/ingest") ||
    pathname.startsWith("/kickoff") ||
    pathname.startsWith("/on-page") ||
    pathname.startsWith("/technical") ||
    pathname.startsWith("/off-page") ||
    pathname.startsWith("/local") ||
    pathname === "/daily-session" ||
    pathname.startsWith("/tools/")
  ) return "overview";
  if (
    pathname.startsWith("/research") ||
    pathname.startsWith("/keywords") ||
    pathname === "/content" ||
    pathname === "/strategy-matrix"
  ) return "research";
  if (pathname.startsWith("/ai-visibility") || pathname.startsWith("/geo")) return "visibility";
  if (pathname.startsWith("/my-site") || pathname.startsWith("/audit") || pathname.startsWith("/search-console")) return "my-site";
  if (
    pathname.startsWith("/ai-tools") ||
    pathname.startsWith("/reports") ||
    pathname.startsWith("/tasks") ||
    pathname.startsWith("/templates")
  ) return "ai-tools";
  if (
    pathname.startsWith("/settings") ||
    pathname.startsWith("/platform") ||
    pathname.startsWith("/operator") ||
    pathname.startsWith("/labs") ||
    pathname.startsWith("/extension")
  ) return "settings";
  return "overview";
}

export interface BreadcrumbTrailItem {
  label: string;
  href?: string;
}

const ROUTE_BREADCRUMBS: Record<string, BreadcrumbTrailItem[]> = {
  "/": [{ label: "Dashboard" }],
  "/dashboard": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Fleet Command Center" }],
  "/ingest": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Universal Data Ingest" }],
  "/kickoff": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Kickoff Discovery (#1)" }],
  "/on-page": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "On-Page SEO (#3-#11)" }],
  "/technical": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Technical SEO (#12-#16)" }],
  "/off-page": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Off-Page & PR (#17-#22)" }],
  "/local": [{ label: "Hospitality Suite", href: "/dashboard" }, { label: "Local Citations (#23)" }],
  "/overview": [{ label: "SEO Studio", href: "/overview" }, { label: "Dashboard" }],
  "/research/keywords": [{ label: "Research", href: "/research/keywords" }, { label: "Keyword Research" }],
  "/research/domain-overview": [{ label: "Research", href: "/research/keywords" }, { label: "Domain Overview" }],
  "/research/backlinks": [{ label: "Research", href: "/research/keywords" }, { label: "Backlinks" }],
  "/ai-visibility/prompt-research": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Research" }],
  "/ai-visibility/prompt-explorer": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Explorer" }],
  "/ai-visibility/prompt-tracking": [{ label: "AI Visibility", href: "/ai-visibility/prompt-research" }, { label: "Prompt Tracking" }],
  "/my-site/gsc-insights": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Search Console (CSV)" }],
  "/my-site/local-seo": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Local SEO" }],
  "/my-site/saved-keywords": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Saved Keywords" }],
  "/my-site/site-audit": [{ label: "My Site", href: "/my-site/site-audit" }, { label: "Site Audit" }],
  "/ai-tools/reports": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Reports" }],
  "/ai-tools/context": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Project Context" }],
  "/ai-tools/agent-setup": [{ label: "AI Tools", href: "/ai-tools/reports" }, { label: "Agent Setup" }],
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
  "/settings/ai-training": [{ label: "Settings", href: "/settings/ai" }, { label: "AI Training" }],
  "/settings/property": [{ label: "Settings", href: "/settings/ai" }, { label: "Property Profile" }],
  "/platform": [{ label: "Settings", href: "/settings/ai" }, { label: "Operator Console" }],
  "/operator": [{ label: "Settings", href: "/settings/ai" }, { label: "Operator Loop" }],
  "/labs": [{ label: "Settings", href: "/settings/ai" }, { label: "Sandbox" }],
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
