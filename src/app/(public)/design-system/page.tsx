import type { Metadata } from "next";
import Link from "next/link";
import { DesignSystemClient } from "@/components/pages/DesignSystemClient";

export const metadata: Metadata = {
  title: "Design System — SEO & GEO Studio",
  description:
    "Live design tokens, severity badges, elevation levels, and motion primitives for SEO & GEO Studio.",
  alternates: { canonical: "/design-system" },
};

export default function DesignSystemPage() {
  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb Navigation" className="flex items-center gap-2 text-caption text-text-muted">
        <Link href="/" className="hover:underline">Home</Link>
        <span>/</span>
        <span className="font-medium text-text">Design System</span>
      </nav>
      <DesignSystemClient />
    </div>
  );
}
