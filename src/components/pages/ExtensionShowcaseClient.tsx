"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FolderArchive,
  Heading,
  Image as ImageIcon,
  Layers,
  Puzzle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import {
  CountUp,
  GradientUnderline,
  Magnetic,
  Reveal,
  SignalPulse,
  Spotlight,
  Stagger,
  StaggerItem,
} from "@/components/motion";
import { LottieScene } from "@/components/motion/LottieScene";
import { Badge, Button, Card } from "@/components/ui/index";
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_SPRINGS } from "@/lib/motion/config";
import { cn } from "@/lib/utils";

const INSTALL_STEPS = [
  {
    step: "1",
    title: "Download and unzip the bundle",
    body: "Download seo-studio.zip below and extract it into a stable folder on your workstation.",
    icon: FolderArchive,
  },
  {
    step: "2",
    title: "Open Chrome Extensions",
    body: "Open chrome://extensions in Chromium and toggle Developer mode in the top-right header.",
    icon: Puzzle,
  },
  {
    step: "3",
    title: "Load unpacked & inspect live DOM",
    body: "Click Load unpacked, choose the extracted folder, pin the icon, and run 100-point audits in Chrome.",
    icon: ShieldCheck,
  },
] as const;

export function ExtensionShowcaseClient() {
  const prefersReduced = useReducedMotion();
  const [simView, setSimView] = React.useState<"popup" | "sidepanel">("popup");
  const [overlayMode, setOverlayMode] = React.useState<"headings" | "alts" | "schemas">("headings");

  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const springRotateX = useSpring(rotateX, MOTION_SPRINGS.interactive);
  const springRotateY = useSpring(rotateY, MOTION_SPRINGS.interactive);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rotateX.set(-py * 6);
    rotateY.set(px * 8);
  };

  const handlePointerLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
  };

  return (
    <div className="space-y-10 pb-10">
      {/* Header Hero */}
      <header className="glass-surface relative overflow-hidden rounded-lg border border-border p-6 md:p-8">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Badge variant="neutral" className="gap-2">
              <SignalPulse tone="brand" />
              <span>Manifest V3 · Live DOM &amp; GEO Side Panel</span>
            </Badge>

            <div className="space-y-2">
              <h1 className="font-display text-display text-text">
                SEO &amp; GEO Studio Browser Extension
              </h1>
              <GradientUnderline />
            </div>

            <p className="max-w-[66ch] text-body text-text-muted">
              Audit rendered DOM titles and meta pixel widths against 580 px / 920 px limits, inspect
              JSON-LD graphs, toggle live visual DOM overlays, and score GEO AI citability inside Chrome.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Magnetic>
                <a
                  href="/seo-studio.zip"
                  download="seo-studio.zip"
                  className="accent-gradient-bg inline-flex h-10 items-center justify-center gap-2 rounded-sm px-4 text-body font-medium text-brand-fg shadow-card transition hover:opacity-95 active:scale-[0.97]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download Extension (.zip)
                </a>
              </Magnetic>
              <Button variant="secondary" asChild>
                <Link href="/design-system">Inspect Motion &amp; UI System</Link>
              </Button>
            </div>
          </div>

          {/* Interactive 3D-Tilt Chrome Extension Telemetry Simulator */}
          <div className="lg:col-span-5">
            <motion.div
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              animate={prefersReduced ? undefined : { y: [-3, 3, -3] }}
              transition={
                prefersReduced
                  ? undefined
                  : { duration: 5.5, repeat: Infinity, ease: "easeInOut" }
              }
              style={
                prefersReduced
                  ? undefined
                  : {
                      rotateX: springRotateX,
                      rotateY: springRotateY,
                      transformPerspective: 920,
                    }
              }
            >
              <Card className="glass-surface overflow-hidden shadow-float">
                <Spotlight className="space-y-4 p-4">
                  <div className="flex items-center justify-between border-b border-border/70 pb-3">
                    <div className="flex items-center gap-2">
                      <LottieScene variant="radar-scan" size={28} />
                      <div>
                        <p className="font-display text-caption font-semibold text-text">
                          Extension Telemetry Preview
                        </p>
                        <p className="text-[11px] text-text-muted">v3.2.1 · Live Vector Engine</p>
                      </div>
                    </div>

                    <div className="inline-flex rounded-sm border border-border bg-surface-2 p-0.5 text-caption">
                      {(["popup", "sidepanel"] as const).map((tab) => {
                        const active = simView === tab;
                        return (
                          <button
                            key={tab}
                            type="button"
                            onClick={() => setSimView(tab)}
                            className={cn(
                              "relative rounded-sm px-2.5 py-1 text-[11px] font-medium transition-colors",
                              active ? "text-text" : "text-text-muted hover:text-text"
                            )}
                          >
                            {active && (
                              <motion.span
                                layoutId="ext-page-sim-tab"
                                transition={MOTION_SPRINGS.interactive}
                                className="absolute inset-0 rounded-sm bg-surface shadow-card"
                              />
                            )}
                            <span className="relative z-10 capitalize">
                              {tab === "popup" ? "Popup" : "Side Panel"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <AnimatePresence mode="wait" initial={false}>
                    {simView === "popup" ? (
                      <motion.div
                        key="popup"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.reveal }}
                        className="space-y-3"
                      >
                        <div className="flex items-center justify-between rounded-md border border-border bg-surface/85 p-3">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                              SEO &amp; GEO Health
                            </p>
                            <p className="nums font-display text-title font-semibold text-text">
                              <CountUp value={94} /> <span className="text-caption text-text-muted">/ 100</span>
                            </p>
                            <p className="text-[11px] text-success-fg">Direct Booking &amp; Schema Verified</p>
                          </div>
                          <LottieScene variant="empty-passed" size={58} />
                        </div>

                        {/* Interactive Neural Packet Flow SVG */}
                        <div className="rounded-md border border-border bg-surface/85 px-3 py-2">
                          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                            <span>Live Neural Telemetry Flow</span>
                            <span className="text-success-fg">60 FPS Vector</span>
                          </div>
                          <svg viewBox="0 0 280 42" className="h-10 w-full overflow-visible" aria-hidden="true">
                            <path
                              d="M 24 21 C 62 6, 86 36, 124 21 C 162 6, 200 36, 256 21"
                              fill="none"
                              stroke="rgb(var(--border))"
                              strokeWidth="1.5"
                            />
                            <path
                              d="M 24 21 C 62 6, 86 36, 124 21 C 162 6, 200 36, 256 21"
                              fill="none"
                              stroke="rgb(var(--brand))"
                              strokeWidth="2"
                              strokeDasharray="8 16"
                            >
                              {!prefersReduced && (
                                <animate
                                  attributeName="stroke-dashoffset"
                                  from="24"
                                  to="0"
                                  dur="1.4s"
                                  repeatCount="indefinite"
                                />
                              )}
                            </path>
                            {[
                              { x: 24, label: "DOM" },
                              { x: 124, label: "SERP px" },
                              { x: 256, label: "GEO AI" },
                            ].map((n) => (
                              <g key={n.label} transform={`translate(${n.x}, 21)`}>
                                <circle r="6" fill="rgb(var(--surface))" stroke="rgb(var(--brand))" strokeWidth="1.8" />
                                <text y="15" textAnchor="middle" fill="rgb(var(--text-muted))" fontSize="8">
                                  {n.label}
                                </text>
                              </g>
                            ))}
                          </svg>
                        </div>

                        <div className="space-y-2 rounded-md border border-border bg-surface/85 p-3 text-caption">
                          <div className="flex items-center justify-between">
                            <span className="text-text-muted">Title SERP Width</span>
                            <span className="nums font-semibold text-success-fg">512 / 580 px</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                            <motion.div
                              className="accent-gradient-bg h-full origin-left rounded-full"
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 512 / 580 }}
                              transition={MOTION_SPRINGS.interactive}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: "headings", label: "Headings", icon: Heading },
                              { id: "alts", label: "Image Alts", icon: ImageIcon },
                              { id: "schemas", label: "JSON-LD", icon: Code2 },
                            ] as const
                          ).map((item) => {
                            const Icon = item.icon;
                            const active = overlayMode === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setOverlayMode(item.id)}
                                className={cn(
                                  "flex items-center justify-center gap-1 rounded-sm border px-2 py-1.5 text-[11px] font-medium transition-colors",
                                  active
                                    ? "border-brand bg-brand-soft text-text"
                                    : "border-border bg-surface text-text-muted hover:text-text"
                                )}
                              >
                                <Icon className="h-3 w-3" aria-hidden="true" />
                                <span>{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="sidepanel"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: MOTION_DURATIONS.fast, ease: MOTION_EASINGS.reveal }}
                        className="space-y-3"
                      >
                        <div className="flex items-center gap-3 rounded-md border border-border bg-surface/85 p-3">
                          <LottieScene variant="neural-wave" size={44} />
                          <div className="min-w-0 flex-1">
                            <p className="text-body font-semibold text-text">8-Workspace Side Panel</p>
                            <p className="truncate text-caption text-text-muted">
                              Overview, Live Audit, Compare, Studio, Dataset, Overlays, Batch, Settings
                            </p>
                          </div>
                        </div>
                        <ul className="space-y-2 text-caption">
                          <li className="flex items-center justify-between rounded-sm border border-border bg-surface/85 px-3 py-2">
                            <span className="inline-flex items-center gap-2 text-text">
                              <CheckCircle2 className="h-3.5 w-3.5 text-success-fg" aria-hidden="true" />
                              One-click Auto-Fix Code Drawer
                            </span>
                            <Badge variant="success">Verified</Badge>
                          </li>
                          <li className="flex items-center justify-between rounded-sm border border-border bg-surface/85 px-3 py-2">
                            <span className="inline-flex items-center gap-2 text-text">
                              <Eye className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                              Live Visual DOM Overlay Inspector
                            </span>
                            <Badge variant="neutral">MV3</Badge>
                          </li>
                          <li className="flex items-center justify-between rounded-sm border border-border bg-surface/85 px-3 py-2">
                            <span className="inline-flex items-center gap-2 text-text">
                              <Layers className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                              Six Vertical Packs Active
                            </span>
                            <Badge variant="outline">Hotel First</Badge>
                          </li>
                        </ul>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Spotlight>
              </Card>
            </motion.div>
          </div>
        </div>
      </header>

      {/* Install Steps */}
      <Reveal className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-title text-text">Install Unpacked Bundle</h2>
            <p className="text-body text-text-muted">
              Three steps to pin the live MV3 inspector in Chrome or Chromium browsers.
            </p>
          </div>
          <Badge variant="outline" className="gap-1.5">
            <Sparkles className="h-3 w-3 text-brand" aria-hidden="true" />
            <span>CSP-safe local build</span>
          </Badge>
        </div>

        <Stagger className="grid gap-5 md:grid-cols-3">
          {INSTALL_STEPS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <StaggerItem key={item.step} index={idx}>
                <Card className="h-full overflow-hidden">
                  <Spotlight className="space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <span className="nums inline-flex h-7 w-7 items-center justify-center rounded-sm bg-brand-soft font-mono text-caption font-semibold text-text">
                        {item.step}
                      </span>
                      <Icon className="h-5 w-5 text-brand" aria-hidden="true" />
                    </div>
                    <h3 className="text-heading text-text">{item.title}</h3>
                    <p className="max-w-[72ch] text-caption leading-relaxed text-text-muted">
                      {item.body}
                    </p>
                  </Spotlight>
                </Card>
              </StaggerItem>
            );
          })}
        </Stagger>
      </Reveal>
    </div>
  );
}
