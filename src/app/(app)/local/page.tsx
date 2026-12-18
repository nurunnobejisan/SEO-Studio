import type { Metadata } from "next";
import { LocalWorkbenchClient } from "@/components/hospitality/LocalWorkbenchClient";

export const metadata: Metadata = {
  title: "Local SEO & NAP Citations (/local) — SEO & GEO Studio",
};

export default function LocalWorkbenchRoute() {
  return <LocalWorkbenchClient />;
}
