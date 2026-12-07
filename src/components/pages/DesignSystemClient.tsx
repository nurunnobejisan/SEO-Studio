"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Layers,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
} from "lucide-react";
import { CategoryDonutChart, KpiTile, ScoreRing, Sparkline } from "@/components/data/index";
import {
  CountUp,
  GradientUnderline,
  Magnetic,
  MaskedWordReveal,
  Reveal,
  RollingNumber,
  SignalPulse,
  Spotlight,
  Stagger,
  StaggerItem,
  triggerCircularThemeTransition,
} from "@/components/motion";
import { LottieScene } from "@/components/motion/LottieScene";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Skeleton,
  Switch,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  toast,
} from "@/components/ui/index";
import {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  STAGGER_CONFIG,
} from "@/lib/motion/config";

const SEVERITY_TOKENS = [
  {
    name: "Critical",
    bgClass: "bg-error-soft",
    fgClass: "text-error-fg",
    dotClass: "bg-error",
    badge: "error" as const,
    icon: AlertCircle,
    token: "--error / --error-soft",
  },
  {
    name: "High",
    bgClass: "bg-high-soft",
    fgClass: "text-high-fg",
    dotClass: "bg-high",
    badge: "warning" as const,
    badgeClass: "bg-high-soft text-high-fg border-high/30",
    icon: AlertTriangle,
    token: "--high / --high-soft",
  },
  {
    name: "Medium",
    bgClass: "bg-warning-soft",
    fgClass: "text-warning-fg",
    dotClass: "bg-warning",
    badge: "warning" as const,
    icon: AlertTriangle,
    token: "--warning / --warning-soft",
  },
  {
    name: "Low",
    bgClass: "bg-notice-soft",
    fgClass: "text-notice-fg",
    dotClass: "bg-notice",
    badge: "notice" as const,
    icon: Info,
    token: "--notice / --notice-soft",
  },
  {
    name: "Passed",
    bgClass: "bg-success-soft",
    fgClass: "text-success-fg",
    dotClass: "bg-success",
    badge: "success" as const,
    icon: CheckCircle2,
    token: "--success / --success-soft",
  },
];

const RADIUS_SCALE = [
  { label: "8px (sm)", cssVar: "var(--radius-sm)" },
  { label: "12px (md)", cssVar: "var(--radius-md)" },
  { label: "20px (lg)", cssVar: "var(--radius-lg)" },
  { label: "28px (xl)", cssVar: "var(--radius-xl)" },
];

const SHADOW_LEVELS = [
  { label: "Level 1 — Surface Card", className: "shadow-card", varName: "--shadow-1" },
  { label: "Level 2 — Raised Panel", className: "shadow-panel", varName: "--shadow-2" },
  { label: "Level 3 — Floating Overlay", className: "shadow-float", varName: "--shadow-3" },
  { label: "Level 4 — Dialog / Palette", className: "shadow-modal", varName: "--shadow-4" },
  { label: "Accent Focus & Active Glow", className: "shadow-glow", varName: "--shadow-glow" },
];

export function DesignSystemClient() {
  const [darkTheme, setDarkTheme] = React.useState(false);
  const [loadingDemo, setLoadingDemo] = React.useState(false);
  const [switchDemo, setSwitchDemo] = React.useState(true);
  const [rollingCount, setRollingCount] = React.useState(42);
  const [staggerSeed, setStaggerSeed] = React.useState(0);

  React.useEffect(() => {
    setDarkTheme(document.documentElement.classList.contains("dark"));
  }, []);

  function handleThemeToggle(event: React.MouseEvent<HTMLButtonElement>) {
    const nextDark = !darkTheme;
    const rect = event.currentTarget.getBoundingClientRect();
    triggerCircularThemeTransition(
      () => {
        document.documentElement.classList.toggle("dark", nextDark);
        try {
          window.localStorage.setItem("seo_studio_theme_v1", nextDark ? "dark" : "light");
        } catch {
          /* ignore */
        }
        setDarkTheme(nextDark);
      },
      { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    );
  }

  function runLoadingDemo() {
    setLoadingDemo(true);
    setTimeout(() => {
      setLoadingDemo(false);
      toast.success("Verification run finished");
    }, 1200);
  }

  return (
    <TooltipProvider>
      <div className="space-y-12 pb-12">
        {/* Hero */}
        <header className="glass-surface relative overflow-hidden rounded-lg border border-border p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2.5">
              <Badge variant="neutral" className="gap-2">
                <SignalPulse tone="brand" />
                <span>Design System &amp; Motion Specification</span>
              </Badge>
              <h1 className="font-display text-display text-text">
                <MaskedWordReveal text="SEO & GEO Studio Interface System" />
              </h1>
              <GradientUnderline />
              <p className="max-w-[68ch] text-body text-text-muted">
                Live token matrix, interactive UI states, semantic severity badges, and spring-driven motion
                primitives shared across every workspace screen.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={handleThemeToggle}
                icon={
                  darkTheme ? (
                    <Sun className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4" aria-hidden="true" />
                  )
                }
              >
                {darkTheme ? "Switch to light" : "Switch to dark"}
              </Button>
            </div>
          </div>
        </header>

        {/* Color & Severity Tokens */}
        <Reveal className="space-y-4">
          <div>
            <h2 className="font-display text-title text-text">Severity &amp; Surface Tokens</h2>
            <p className="text-body text-text-muted">
              Every severity tier pairs a dedicated color token with a distinct status icon and label.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SEVERITY_TOKENS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.name} className="overflow-hidden">
                  <Spotlight className="space-y-3 p-4">
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-sm ${item.bgClass} ${item.fgClass}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <Badge
                        variant={item.badge}
                        className={"badgeClass" in item ? item.badgeClass : undefined}
                        dot
                      >
                        {item.name}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-body font-semibold text-text">{item.name}</p>
                      <p className="font-mono text-caption text-text-muted">{item.token}</p>
                    </div>
                  </Spotlight>
                </Card>
              );
            })}
          </div>
        </Reveal>

        {/* Typography, Radii & Elevation */}
        <Reveal delay={0.05} className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>Fluid Typography &amp; Tabular Numerals</CardTitle>
                <CardDescription>
                  Space Grotesk display scale paired with Geist Sans and tabular metric numerals.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="border-b border-border/60 pb-2">
                <span className="font-mono text-caption text-text-muted">.font-display .text-display</span>
                <p className="font-display text-display text-text">Audit Overview</p>
              </div>
              <div className="border-b border-border/60 pb-2">
                <span className="font-mono text-caption text-text-muted">.font-display .text-title</span>
                <p className="font-display text-title text-text">Prioritized Issues</p>
              </div>
              <div className="border-b border-border/60 pb-2">
                <span className="font-mono text-caption text-text-muted">.text-heading / .text-body / .nums</span>
                <p className="text-heading text-text">Crawl Depth &amp; Schema Matrix</p>
                <p className="nums text-body text-text-muted">98.4% indexed · 1,248 URLs · 412 ms latency</p>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <div>
                <CardTitle>8px Grid Radii &amp; 4-Level Elevation</CardTitle>
                <CardDescription>
                  Consistent container curvature (8 / 12 / 20 / 28px) and layered shadows.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {RADIUS_SCALE.map((rad) => (
                  <div
                    key={rad.label}
                    className="flex h-16 items-center justify-center border border-border bg-surface-2 px-2 text-center text-caption font-medium text-text"
                    style={{ borderRadius: rad.cssVar }}
                  >
                    {rad.label}
                  </div>
                ))}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {SHADOW_LEVELS.map((sh) => (
                  <div
                    key={sh.label}
                    className={`rounded-md border border-border bg-surface px-3 py-2.5 ${sh.className}`}
                  >
                    <p className="text-caption font-medium text-text">{sh.label}</p>
                    <p className="font-mono text-[11px] text-text-muted">{sh.varName}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </Reveal>

        {/* Interactive UI Primitives */}
        <Reveal delay={0.1} className="space-y-4">
          <div>
            <h2 className="font-display text-title text-text">Interactive Controls &amp; Overlays</h2>
            <p className="text-body text-text-muted">
              Buttons with magnetic pull and 0.97 press scale, spring overlays, switches, and inputs.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Buttons, Badges &amp; Overlays</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <Magnetic>
                    <Button variant="primary" loading={loadingDemo} onClick={runLoadingDemo}>
                      Trigger magnetic button
                    </Button>
                  </Magnetic>
                  <Button variant="secondary" onClick={() => toast.info("Toast notification triggered")}>
                    Trigger toast
                  </Button>
                  <Button variant="ghost" onClick={() => setRollingCount((c) => c + 7)}>
                    Increment count ({rollingCount})
                  </Button>
                  <Button variant="destructive" size="sm">
                    Reset state
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-border/70 pt-4">
                  <Dialog>
                    <DialogTrigger asChild>
                      <Button variant="secondary" size="sm">
                        Open spring modal
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Modal Dialog</DialogTitle>
                        <DialogDescription>
                          Enters with backdrop blur and spring physics, traps focus, and closes on Escape.
                        </DialogDescription>
                      </DialogHeader>
                      <DialogFooter>
                        <Button variant="primary" onClick={() => toast.success("Modal confirmed")}>
                          Confirm action
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>

                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="secondary" size="sm">
                        Open slide-over drawer
                      </Button>
                    </SheetTrigger>
                    <SheetContent side="right">
                      <SheetHeader>
                        <SheetTitle>Inspector Drawer</SheetTitle>
                        <SheetDescription>
                          Spring slide-over drawer used for audit remediation and rule inspection.
                        </SheetDescription>
                      </SheetHeader>
                      <div className="p-5 text-body text-text-muted">
                        Drawer body content renders cleanly above the translucent backdrop.
                      </div>
                    </SheetContent>
                  </Sheet>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button variant="ghost" size="sm">
                        Hover for tooltip
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Press Cmd+K anywhere to jump between routes</TooltipContent>
                  </Tooltip>
                </div>

                <div className="flex flex-wrap items-center gap-4 border-t border-border/70 pt-4">
                  <label className="inline-flex items-center gap-2 text-body text-text">
                    <Switch checked={switchDemo} onCheckedChange={setSwitchDemo} />
                    <span>Brand guardrail active</span>
                  </label>
                  <Badge variant="outline">Outline</Badge>
                  <Badge variant="neutral">Neutral</Badge>
                  <Badge variant="brand">Brand</Badge>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Inputs &amp; Validation States</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Input label="Property Domain" defaultValue="https://harbor-hotel-example.com" />
                <Input
                  label="Validation Error State"
                  defaultValue="invalid-url"
                  error="Enter a valid https:// origin before crawling"
                />
                <Textarea label="Guardrail Notes" rows={2} defaultValue="Avoid superlatives in room captions." />
                <div className="space-y-2 pt-1">
                  <span className="text-caption text-text-muted">Shimmer Skeleton Region</span>
                  <Skeleton className="h-7 w-full" />
                </div>
              </CardContent>
            </Card>
          </div>
        </Reveal>

        {/* Data & Motion Primitives */}
        <Reveal delay={0.14} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-title text-text">Data &amp; Motion Primitives</h2>
              <p className="text-body text-text-muted">
                Central choreography constants from <code className="font-mono">src/lib/motion/config.ts</code>.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setStaggerSeed((s) => s + 1)}
              icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Replay motion
            </Button>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <ScoreRing score={91} label="Animated ScoreRing" subtitle="Sweeps from 0 on mount" />
              <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3">
                <div>
                  <p className="text-caption text-text-muted">CountUp / RollingNumber</p>
                  <p className="nums font-display text-title font-semibold text-text">
                    <CountUp value={1284} /> · <RollingNumber value={rollingCount} />
                  </p>
                </div>
                <Sparkline data={[14, 19, 17, 25, 29, 34]} tone="brand" />
              </div>
            </Card>

            <CategoryDonutChart
              centerValue={91}
              centerLabel="Score"
              data={[
                { name: "Critical", value: 2, tone: "error" },
                { name: "Medium", value: 6, tone: "warning" },
                { name: "Passed", value: 18, tone: "success" },
              ]}
            />

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                  <CardTitle>Vector Lottie Scenes</CardTitle>
                </div>
                <CardDescription>Zero GIFs; vector Lottie &amp; animated SVG only</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-2">
                <div className="flex flex-col items-center gap-1 text-caption text-text-muted">
                  <LottieScene variant="empty-passed" size={54} />
                  <span>Resolved</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-caption text-text-muted">
                  <LottieScene variant="empty-search" size={54} />
                  <span>Filter Empty</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-caption text-text-muted">
                  <LottieScene variant="radar-scan" size={54} />
                  <span>Radar Orbit</span>
                </div>
                <div className="flex flex-col items-center gap-1 text-caption text-text-muted">
                  <LottieScene variant="neural-wave" size={54} />
                  <span>Neural Wave</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Stagger Showcase & Motion Specs */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-brand" aria-hidden="true" />
                  <CardTitle>Stagger Container ({STAGGER_CONFIG.step * 1000}ms step)</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <Stagger key={staggerSeed} className="grid grid-cols-3 gap-2.5">
                  {["Crawling", "Indexing", "Content", "Performance", "GEO Visibility", "Guardrails"].map(
                    (label, idx) => (
                      <StaggerItem key={label} index={idx}>
                        <KpiTile label={label} value={84 + idx * 2} />
                      </StaggerItem>
                    )
                  )}
                </Stagger>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Central Motion Presets</CardTitle>
                <CardDescription>Shared timings and spring parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 font-mono text-caption">
                <div className="flex justify-between border-b border-border/60 py-1.5">
                  <span className="text-text-muted">Durations (micro/comp/reveal)</span>
                  <span className="nums text-text">
                    {MOTION_DURATIONS.micro}s / {MOTION_DURATIONS.component}s / {MOTION_DURATIONS.reveal}s
                  </span>
                </div>
                <div className="flex justify-between border-b border-border/60 py-1.5">
                  <span className="text-text-muted">Reveal Cubic Bezier</span>
                  <span className="nums text-text">[{MOTION_EASINGS.reveal.join(", ")}]</span>
                </div>
                <div className="flex justify-between border-b border-border/60 py-1.5">
                  <span className="text-text-muted">Interactive Spring</span>
                  <span className="nums text-text">
                    k={MOTION_SPRINGS.interactive.stiffness}, d={MOTION_SPRINGS.interactive.damping}
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-text-muted">Stagger Max Cap</span>
                  <span className="nums text-text">{STAGGER_CONFIG.maxItems} items</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </Reveal>
      </div>
    </TooltipProvider>
  );
}
