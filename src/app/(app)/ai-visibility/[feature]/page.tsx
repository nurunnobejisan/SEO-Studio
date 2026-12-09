import { notFound } from "next/navigation";
import { WorkspaceFeatureClient, type WorkspaceModule } from "@/components/open-seo/WorkspaceFeatureClient";

const modules: Record<string, WorkspaceModule> = { "prompt-research": "prompt-research", "prompt-explorer": "prompt-explorer", "prompt-tracking": "prompt-tracking" };

export default function AiVisibilityFeaturePage({ params }: { params: { feature: string } }) {
  const featureModule = modules[params.feature];
  if (!featureModule) notFound();
  return <WorkspaceFeatureClient module={featureModule} />;
}
