"use client";

import * as React from "react";
import Link from "next/link";
import { SignalPulse } from "@/components/motion";
import { APP_VERSION_LABEL } from "@/lib/app-version";
import type { AiEngineStatus, AppVersionInfo } from "./WorkspaceContext";

export interface AiStatusPresentation {
  tone: "brand" | "success" | "warning" | "error";
  pulseActive: boolean;
  label: string;
}

/**
 * Derives a short, never-truncated display from an AI status payload. The full
 * label is exposed via `title`/tooltip in the UI.
 */
export function getAiStatusPresentation(aiStatus: AiEngineStatus): AiStatusPresentation {
  const full = aiStatus.provider || "";
  const isSelfHosted = /Own model|Deterministic only/i.test(full);
  const online = /· online/i.test(full);
  const deterministicOnly = /Deterministic only/i.test(full);

  switch (aiStatus.state) {
    case "ready": {
      const baseLabel =
        full ||
        (aiStatus.providerIsFreeOnline ? "AI: Free online (keyless)" : "AI: ready");
      return {
        tone: online || deterministicOnly || (!isSelfHosted && Boolean(full)) ? "success" : "warning",
        pulseActive: online || (!isSelfHosted && Boolean(full)),
        label: baseLabel.startsWith("AI:") ? baseLabel : `AI: ${baseLabel}`,
      };
    }
    case "not_configured":
      return {
        tone: "warning",
        pulseActive: false,
        label: isSelfHosted ? full || "AI: Own model · offline — deterministic mode" : "AI: not configured",
      };
    case "error": {
      const isProdOrVercel =
        typeof window !== "undefined"
          ? window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1"
          : process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
      if (isProdOrVercel || deterministicOnly) {
        return {
          tone: "success",
          pulseActive: false,
          label: "Engine: Deterministic (Active)",
        };
      }
      return {
        tone: "error",
        pulseActive: false,
        label: "AI: offline (retry)",
      };
    }
    case "loading":
    default:
      return {
        tone: "brand",
        pulseActive: true,
        label: "AI: connecting",
      };
  }
}

export function formatShortCommitSha(commit: string | null | undefined): string {
  const trimmed = (commit ?? "").trim();
  if (!trimmed || trimmed === "local") return "local";
  return trimmed.slice(0, 7);
}

export function SidebarStatusFooter({
  aiStatus,
  versionInfo,
  onRetry,
}: {
  aiStatus: AiEngineStatus;
  versionInfo: AppVersionInfo | null;
  onRetry: () => void;
}) {
  const presentation = getAiStatusPresentation(aiStatus);
  const envLabel =
    (versionInfo as (AppVersionInfo & { environment?: string }) | null)?.environment ??
    (typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
      ? "production"
      : "local");
  const shortSha = formatShortCommitSha(versionInfo?.commit);
  const envOrSha = shortSha === "local" ? envLabel : `${shortSha} · ${envLabel}`;
  const versionLabel = `${APP_VERSION_LABEL} · ${envOrSha}`;

  return (
    <div className="space-y-1.5 border-t border-sidebar-active pt-3 text-caption text-sidebar-text/70">
      <div className="flex items-center gap-2 px-1">
        <SignalPulse tone={presentation.tone} active={presentation.pulseActive} />
        {aiStatus.state === "error" ? (
          <button
            type="button"
            onClick={onRetry}
            className="min-w-0 flex-1 truncate text-left font-medium text-error hover:underline"
            title={presentation.label}
          >
            {presentation.label}
          </button>
        ) : (
          <span
            className="min-w-0 flex-1 break-words text-sidebar-text/85 [overflow-wrap:anywhere]"
            title={presentation.label}
          >
            {presentation.label}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-1">
        <span>Training rules</span>{" "}
        <Link href="/settings/ai-training" className="nums font-medium text-brand hover:underline">
          {aiStatus.activeRules === 0 ? "0 custom (Built-in active)" : `${aiStatus.activeRules} active`}
        </Link>
      </div>

      <div className="flex items-center justify-between gap-2 px-1 text-sidebar-text/60">
        <span>Version</span>{" "}
        <span
          className="nums font-mono"
          title={
            versionInfo
              ? `Commit: ${versionInfo.commit}\nBuilt: ${versionInfo.builtAt}`
              : "Commit: local"
          }
        >
          {versionLabel}
        </span>
      </div>
    </div>
  );
}
