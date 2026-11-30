import type { Metadata } from "next";
import { AiSettingsClient } from "@/components/pages/AiSettingsClient";

export const metadata: Metadata = {
  title: "AI — SEO & GEO Studio",
};

export default function AiSettingsPage() {
  return <AiSettingsClient />;
}
