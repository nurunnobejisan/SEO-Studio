import { notFound, redirect } from "next/navigation";
import { WorkspaceFeatureClient, type WorkspaceModule } from "@/components/open-seo/WorkspaceFeatureClient";

const modules: Record<string, WorkspaceModule> = { "gsc-insights": "gsc-insights", "local-seo": "local-seo", "saved-keywords": "saved-keywords", "site-audit": "site-audit" };

export default function MySiteFeaturePage({ params }: { params: { feature: string } }) {
  // Rank tracking depended on a paid SERP provider; with zero-key native
  // analysis there is no honest equivalent, so old links land on Saved Keywords.
  if (params.feature === "rank-tracking") redirect("/my-site/saved-keywords");
  const featureModule = modules[params.feature];
  if (!featureModule) notFound();
  return <WorkspaceFeatureClient module={featureModule} />;
}
