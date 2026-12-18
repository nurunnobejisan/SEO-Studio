import type { Metadata } from "next";
import { OnPageWorkbenchClient } from "@/components/hospitality/OnPageWorkbenchClient";

export const metadata: Metadata = {
  title: "On-Page SEO Workbench (/on-page) — SEO & GEO Studio",
};

export default function OnPageWorkbenchRoute() {
  return <OnPageWorkbenchClient />;
}
