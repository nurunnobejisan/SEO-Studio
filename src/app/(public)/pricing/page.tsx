import type { Metadata } from "next";
import Link from "next/link";
import { ILLUSTRATIVE_PRICING_LABEL, PRICING_TIERS } from "@/config/pricing";

export const metadata: Metadata = {
  title: "Illustrative Example Pricing Tiers — SEO & GEO Studio",
  description:
    "Illustrative example pricing tiers for SEO and GEO Studio. Amounts are examples only, not a live offer, and this page has no checkout or billing.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="space-y-8">
      <nav aria-label="Breadcrumb Navigation" className="flex items-center gap-2 text-caption text-text-muted">
        <Link href="/" className="hover:underline">Home</Link>
        <span>/</span>
        <span className="font-medium text-text">Example Pricing</span>
      </nav>

      <header className="telemetry-grid rounded border border-border bg-surface p-6 md:p-8">
        <div className="space-y-3">
          <span className="inline-block rounded-sm bg-brand-soft px-2.5 py-0.5 text-caption font-medium text-text">
            Static illustration · no live offer
          </span>
          <h1 className="text-display text-text">Illustrative Plans for SEO &amp; GEO Studio</h1>
          <p className="max-w-[72ch] text-body text-text-muted">
            These tiers show the shape of a plan, not a purchasable product. Every amount and
            period below is labelled as an example; this page has no checkout or billing.
          </p>
        </div>
      </header>

      <section aria-label="Illustrative pricing tiers" className="grid gap-5 md:grid-cols-3">
        {PRICING_TIERS.map((tier) => (
          <article key={tier.id} className="surface-card space-y-4 p-5">
            <div className="space-y-1">
              <h2 className="text-heading text-text">{tier.name}</h2>
              <p className="text-caption text-text-muted">{tier.summary}</p>
            </div>
            <div className="rounded-sm border border-border bg-surface-2 p-4">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-display font-semibold text-text">{tier.amount}</span>
                <span className="text-caption text-text-muted">{tier.period}</span>
              </div>
              <p className="mt-2 text-caption font-medium text-text">{ILLUSTRATIVE_PRICING_LABEL}</p>
            </div>
            <ul className="space-y-2 text-caption text-text-muted">
              {tier.features.map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <p className="max-w-[72ch] text-caption text-text-muted">
        Tier names and features are static example content. No payment keys, discounts,
        checkout links or measured performance figures appear on this page.
      </p>
    </div>
  );
}
