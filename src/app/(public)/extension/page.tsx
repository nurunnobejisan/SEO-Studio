import type { Metadata } from "next";
import Link from "next/link";
import { ExtensionShowcaseClient } from "@/components/pages/ExtensionShowcaseClient";

export const metadata: Metadata = {
  title: "Chrome Extension Install Guide — SEO & GEO Studio",
  description:
    "Install the SEO & GEO Studio Manifest V3 Chrome extension for live DOM auditing, SERP pixel checking, and schema validation.",
};

export default function ExtensionInstallPage() {
  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb Navigation" className="flex items-center gap-2 text-caption text-text-muted">
        <Link href="/" className="hover:underline">Home</Link>
        <span>/</span>
        <span className="font-medium text-text">Chrome Extension</span>
      </nav>
      <ExtensionShowcaseClient />
    </div>
  );
}
