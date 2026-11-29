import type { Metadata } from "next";
import { OperatorV4Console } from "@/components/OperatorV4Console";

export const metadata: Metadata = {
  title: "Operator Loop — SEO Studio",
  description:
    "Tenant-scoped operator loop: schedules, approvals, healing issues, deployments with one-call rollback, and a compose-only digest.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function OperatorPage() {
  return <OperatorV4Console />;
}
