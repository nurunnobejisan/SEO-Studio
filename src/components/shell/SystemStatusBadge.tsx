"use client";

import * as React from "react";
import { Activity, WifiOff } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/index";
import { cn } from "@/lib/utils";

type HealthState = "checking" | "online" | "degraded" | "offline";

export function SystemStatusBadge() {
  const [state, setState] = React.useState<HealthState>("checking");
  const [detail, setDetail] = React.useState<string>("Checking system status…");

  const checkHealth = React.useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setState("offline");
      setDetail("Offline — Local IndexedDB & deterministic mode active");
      return;
    }

    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) {
        setState("degraded");
        setDetail(`API degraded (HTTP ${res.status}) — Local fallback active`);
        return;
      }
      const data = (await res.json()) as { status?: string; timestamp?: string };
      setState("online");
      setDetail(
        `Backend ${data.status ?? "ok"} • Local-first sync ready`
      );
    } catch {
      setState("offline");
      setDetail("Offline — Local IndexedDB & deterministic mode active");
    }
  }, []);

  React.useEffect(() => {
    void checkHealth();
    const onOnline = () => void checkHealth();
    const onOffline = () => {
      setState("offline");
      setDetail("Offline — Local IndexedDB & deterministic mode active");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const interval = window.setInterval(() => void checkHealth(), 60_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(interval);
    };
  }, [checkHealth]);

  const badgeStyle =
    state === "online"
      ? "border-primary/30 bg-primary/10 text-foreground"
      : state === "offline"
        ? "border-border bg-muted text-muted-foreground"
        : state === "degraded"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-border bg-muted/50 text-muted-foreground";

  const label =
    state === "online"
      ? "Online"
      : state === "offline"
        ? "Offline"
        : state === "degraded"
          ? "Degraded"
          : "Syncing";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => void checkHealth()}
          aria-label={`System status: ${label}. ${detail}`}
          className={cn(
            "hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90",
            badgeStyle
          )}
        >
          {state === "offline" ? (
            <WifiOff className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Activity className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{detail}</TooltipContent>
    </Tooltip>
  );
}
