import { Suspense } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { ScrollProgressBar } from "@/components/motion/ScrollProgressBar";
import { HospitalityProvider } from "@/core/hospitality/store";

export default function AppGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <HospitalityProvider>
        <ScrollProgressBar />
        <AppShell>{children}</AppShell>
      </HospitalityProvider>
    </Suspense>
  );
}
