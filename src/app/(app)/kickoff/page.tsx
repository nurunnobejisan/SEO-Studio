import type { Metadata } from "next";
import { KickoffWorkbenchClient } from "@/components/hospitality/KickoffWorkbenchClient";

export const metadata: Metadata = {
  title: "Kickoff & Discovery Session (/kickoff) — SEO & GEO Studio",
};

export default function KickoffPage() {
  return <KickoffWorkbenchClient />;
}
