import { notFound } from "next/navigation";
import { WorkspaceFeatureClient, type WorkspaceModule } from "@/components/open-seo/WorkspaceFeatureClient";

const modules: Record<string, WorkspaceModule> = { reports: "reports", context: "context", "agent-setup": "agent-setup" };

export default function AiToolsFeaturePage({ params }: { params: { feature: string } }) {
  const featureModule = modules[params.feature];
  if (!featureModule) notFound();
  return <WorkspaceFeatureClient module={featureModule} />;
}
