"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  Building2,
  CheckCircle2,
  Globe,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { PageHeader } from "@/components/data/index";
import {
  CountUp,
  MaskedWordReveal,
  Reveal,
  SignalPulse,
  Spotlight,
  Stagger,
  StaggerItem,
} from "@/components/motion";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { Badge, Button, Card, Input } from "@/components/ui/index";
import { MOTION_SPRINGS } from "@/lib/motion/config";
import { PACK_CATALOG } from "@/packs/catalog";

interface LandingHeroShowcaseProps {
  onOpenPalette: () => void;
  urlInput: string;
  onUrlChange: (val: string) => void;
  onAddByUrl: (e: React.FormEvent) => void;
  addError: string | null;
  adding: boolean;
}

const CAPABILITIES = [
  {
    title: "Technical & GEO Audit",
    detail: "Evaluate crawlability, canonicals, schema graphs, and AI answer-engine citations side by side.",
    icon: Activity,
  },
  {
    title: "SERP Pixel Budgeting",
    detail: "Calibrate title and meta pixel widths dynamically with live truncation previews.",
    icon: Layers,
  },
  {
    title: "Brand Guardrails",
    detail: "Enforce franchise tone, prohibited-term rules, and entity completeness before publishing.",
    icon: ShieldCheck,
  },
  {
    title: "Client-Ready Reports",
    detail: "Assemble modular audit sections with provenance badges and export verified decks.",
    icon: Sparkles,
  },
] as const;

export function LandingHeroShowcase({
  onOpenPalette,
  urlInput,
  onUrlChange,
  onAddByUrl,
  addError,
  adding,
}: LandingHeroShowcaseProps) {
  const prefersReduced = useReducedMotion();
  const trackWrapperRef = React.useRef<HTMLDivElement | null>(null);
  const trackRef = React.useRef<HTMLDivElement | null>(null);

  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const springRotateX = useSpring(rotateX, MOTION_SPRINGS.interactive);
  const springRotateY = useSpring(rotateY, MOTION_SPRINGS.interactive);

  const handleMockupPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rotateX.set(-py * 7);
    rotateY.set(px * 9);
  };

  const handleMockupPointerLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
  };

  React.useEffect(() => {
    if (prefersReduced) return;
    if (typeof window === "undefined" || window.innerWidth < 1024) return;

    let revertCtx: (() => void) | undefined;
    let active = true;

    async function mountScrollPin() {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
      ]);
      if (!active || !trackWrapperRef.current || !trackRef.current) return;

      gsap.registerPlugin(ScrollTrigger);
      const wrapper = trackWrapperRef.current;
      const track = trackRef.current;
      const ctx = gsap.context(() => {
        const distance = Math.max(0, track.scrollWidth - wrapper.clientWidth);
        if (distance <= 32) return;

        gsap.to(track, {
          x: -distance,
          ease: "none",
          scrollTrigger: {
            trigger: wrapper,
            pin: true,
            scrub: 0.75,
            start: "top 16%",
            end: () => `+=${Math.min(distance, 920)}`,
            invalidateOnRefresh: true,
          },
        });
      }, wrapper);

      revertCtx = () => ctx.revert();
    }

    void mountScrollPin();

    return () => {
      active = false;
      revertCtx?.();
    };
  }, [prefersReduced]);

  return (
    <SmoothScroll>
      <div className="space-y-8 pb-10">
        <PageHeader
          title="Dashboard"
          description="Select an existing client property or add a website URL to start auditing."
        />

        {/* Hero Header + Product Mockup */}
        <section className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Reveal>
              <Badge variant="neutral" className="gap-2 px-3 py-1">
                <SignalPulse tone="brand" />
                <span>Six vertical packs • Hotel primary</span>
              </Badge>
            </Reveal>

            <h2 className="font-display text-display text-text">
              <MaskedWordReveal text="Universal SEO & GEO intelligence for teams shipping verified audits." />
            </h2>

            <Reveal delay={0.14}>
              <p className="max-w-[60ch] text-body text-text-muted">
                Audit technical crawlability, generative AI citations, SERP pixel budgets, and
                brand guardrails in one workspace. Start with a hospitality property or enter any domain below.
              </p>
            </Reveal>

            <Reveal delay={0.2}>
              <Card className="glass-surface overflow-hidden">
                <Spotlight className="space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface-2 text-brand">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-body font-semibold text-text">Launch workspace property</p>
                        <p className="text-caption text-text-muted">
                          Select a tracked portfolio property or add a live domain URL
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      icon={<Search className="h-4 w-4" aria-hidden="true" />}
                      onClick={onOpenPalette}
                    >
                      Choose a property
                    </Button>
                  </div>

                  <form onSubmit={onAddByUrl} className="space-y-2.5 border-t border-border/70 pt-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                      <Input
                        type="url"
                        placeholder="https://www.grandhotel-example.com"
                        value={urlInput}
                        onChange={(e) => onUrlChange(e.target.value)}
                        error={addError ?? undefined}
                        aria-label="Property URL"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        loading={adding}
                        icon={<Globe className="h-4 w-4" aria-hidden="true" />}
                        className="shrink-0"
                      >
                        Add property
                      </Button>
                    </div>
                  </form>
                </Spotlight>
              </Card>
            </Reveal>
          </div>

          {/* Floating Cursor-Tilt Audit Preview Mockup */}
          <div className="lg:col-span-5">
            <motion.div
              onPointerMove={handleMockupPointerMove}
              onPointerLeave={handleMockupPointerLeave}
              animate={
                prefersReduced
                  ? undefined
                  : {
                      y: [-4, 4, -4],
                    }
              }
              transition={
                prefersReduced
                  ? undefined
                  : {
                      duration: 6,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }
              }
              style={
                prefersReduced
                  ? undefined
                  : {
                      rotateX: springRotateX,
                      rotateY: springRotateY,
                      transformPerspective: 960,
                    }
              }
              className="will-change-transform"
            >
              <Card className="glass-surface overflow-hidden shadow-float">
                <Spotlight tone="brand" className="space-y-4 p-5">
                  <div className="flex items-center justify-between border-b border-border/70 pb-3">
                    <div>
                      <p className="text-caption font-medium text-text-muted">Sample Audit Snapshot</p>
                      <p className="font-display text-heading font-semibold text-text">
                        Grand Harbor Hotel
                      </p>
                    </div>
                    <Badge variant="success" dot>
                      Hotel Pack
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-md border border-border bg-surface/80 p-3">
                      <p className="text-caption text-text-muted">Health</p>
                      <p className="nums font-display text-title font-semibold text-text">
                        <CountUp value={92} />
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface/80 p-3">
                      <p className="text-caption text-text-muted">GEO Cite</p>
                      <p className="nums font-display text-title font-semibold text-success-fg">
                        <CountUp value={88} suffix="%" />
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface/80 p-3">
                      <p className="text-caption text-text-muted">Title px</p>
                      <p className="nums font-display text-title font-semibold text-text">
                        <CountUp value={518} />
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-2 text-caption">
                    <li className="flex items-center justify-between rounded-sm border border-border/70 bg-surface/70 px-3 py-2">
                      <span className="inline-flex items-center gap-2 text-text">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                        LodgingBusiness JSON-LD verified
                      </span>
                      <span className="nums font-medium text-success-fg">Passed</span>
                    </li>
                    <li className="flex items-center justify-between rounded-sm border border-border/70 bg-surface/70 px-3 py-2">
                      <span className="inline-flex items-center gap-2 text-text">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                        llms.txt machine manifest readable
                      </span>
                      <span className="nums font-medium text-success-fg">200 OK</span>
                    </li>
                    <li className="flex items-center justify-between rounded-sm border border-border/70 bg-surface/70 px-3 py-2">
                      <span className="inline-flex items-center gap-2 text-text">
                        <Activity className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                        Canonical &amp; robots.txt alignment
                      </span>
                      <span className="nums font-medium text-brand">Indexed</span>
                    </li>
                  </ul>
                </Spotlight>
              </Card>
            </motion.div>
          </div>
        </section>

        {/* Six Vertical Packs Horizontal Scroll Showcase */}
        <section aria-label="Six vertical audit packs" className="space-y-4">
          <Reveal className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-title text-text">Six calibrated vertical packs</h2>
              <p className="text-body text-text-muted">
                Schema detectors, weighted scoring matrices, and guardrails tailored to each industry.
              </p>
            </div>
            <Link
              href="/design-system"
              className="text-caption font-medium text-link hover:underline"
            >
              Inspect design system &rarr;
            </Link>
          </Reveal>

          <div ref={trackWrapperRef} className="overflow-hidden">
            <div
              ref={trackRef}
              className="grid gap-4 sm:grid-cols-2 lg:flex lg:flex-nowrap"
            >
              {PACK_CATALOG.map((pack, index) => (
                <Card
                  key={pack.id}
                  className="glass-surface shrink-0 overflow-hidden lg:w-80"
                >
                  <Spotlight className="flex h-full flex-col justify-between space-y-4 p-5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={index === 0 ? "success" : "neutral"}>
                          {index === 0 ? "Primary Pack" : `Pack 0${index + 1}`}
                        </Badge>
                        <span className="nums text-caption text-text-muted">
                          {pack.pageTypes.length} page types
                        </span>
                      </div>
                      <h3 className="font-display text-heading font-semibold text-text">
                        {pack.name}
                      </h3>
                      <p className="text-caption leading-relaxed text-text-muted">
                        {pack.description}
                      </p>
                    </div>

                    <div className="space-y-2 border-t border-border/70 pt-3">
                      <div className="flex items-center justify-between text-caption">
                        <span className="text-text-muted">On-Page / Schema / GEO</span>
                        <span className="nums font-medium text-text">
                          {Math.round(pack.scoringWeights.onPage * 100)} /{" "}
                          {Math.round(pack.scoringWeights.schema * 100)} /{" "}
                          {Math.round(pack.scoringWeights.geoAi * 100)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {pack.signals.schemaTypes.slice(0, 3).map((schema) => (
                          <Badge key={schema} variant="outline" className="text-[11px]">
                            {schema}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </Spotlight>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section aria-label="Platform capabilities" className="space-y-4">
          <Reveal>
            <h2 className="font-display text-title text-text">Core studio workflow</h2>
          </Reveal>
          <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <StaggerItem key={cap.title} index={idx}>
                  <Card className="h-full overflow-hidden">
                    <Spotlight className="space-y-2.5 p-4">
                      <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-brand-soft text-brand">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <h3 className="text-body font-semibold text-text">{cap.title}</h3>
                      <p className="text-caption leading-relaxed text-text-muted">{cap.detail}</p>
                    </Spotlight>
                  </Card>
                </StaggerItem>
              );
            })}
          </Stagger>
        </section>
      </div>
    </SmoothScroll>
  );
}
