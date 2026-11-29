"use client";

import * as React from "react";
import Link from "next/link";
import { SignalPulse } from "@/components/motion";
import type { AiEngineStatus, AppVersionInfo } from "./WorkspaceContext";

export interface AiStatusPresentation {
  tone: "brand" | "success" | "warning" | "error";
  pulseActive: boolean;
  label: string;
}

export function getAiStatusPresentation(aiStatus: AiEngineStatus): AiStatusPresentation {
  switch (aiStatus.state) {
    case "ready":
      return {
        tone: "success",
        pulseActive: true,
        label: `AI: ${aiStatus.provider || "ready"}`,
      };
    case "not_configured":
      return {
        tone: "warning",
        pulseActive: false,
        label: "AI: not configured",
      };
    case "error":
      return {
        tone: "error",
        pulseActive: false,
        label: "AI: offline (retry)",
      };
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
  const shortSha = formatShortCommitSha(versionInfo?.commit);

  return (
    <div className="space-y-1.5 border-t border-sidebar-active pt-3 text-caption text-sidebar-text/70">
      <div className="flex items-center gap-2 px-1">
        <SignalPulse tone={presentation.tone} active={presentation.pulseActive} />
        {aiStatus.state === "error" ? (
          <button
            type="button"
            onClick={onRetry}
            className="truncate text-left font-medium text-error hover:underline focus-visible:outline-none focus-visible:underline"
          >
            {presentation.label}
          </button>
        ) : (
          <span className="truncate text-sidebar-text/85" title={presentation.label}>
            {presentation.label}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between px-1">
        <span>Training rules</span>
        <Link href="/settings/ai-training" className="nums font-medium text-brand hover:underline">
          {aiStatus.activeRules} active
        </Link>
      </div>

      <div className="flex items-center justify-between px-1 text-sidebar-text/60">
        <span>Version</span>
        <span
          className="nums font-mono"
          title={
            versionInfo
              ? `Commit: ${versionInfo.commit}\nBuilt: ${versionInfo.builtAt}`
              : "Commit: local"
          }
        >
          v3.1.0 · {shortSha}
        </span>
      </div>
    </div>
  );
}
