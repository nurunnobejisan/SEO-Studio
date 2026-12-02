import React, { useMemo, useState } from "react";
import { Cpu, Globe, RefreshCw } from "lucide-react";
import {
  OFFLINE_MODEL_ID,
  type OfflineSeoBackendStatus,
  probeOfflineSeoBackend,
  runBanglaNormalizerDiagnostic,
  runOfflineSeoDiagnostic,
} from "../engine/bangla-offline-diagnostics";
import type { PageAuditData } from "../types/extension";
import { loadExtensionOptions } from "../utils/extensionOptions";
import { META_DESC_PIXEL_LIMIT, TITLE_PIXEL_LIMIT } from "../utils/pixelCalculator";

interface Props {
  data: PageAuditData;
}

export function BanglaOfflineDiagnosticsCard({ data }: Props) {
  const [backendStatus, setBackendStatus] = useState<OfflineSeoBackendStatus | null>(null);
  const [probing, setProbing] = useState(false);

  const bangla = useMemo(() => runBanglaNormalizerDiagnostic(data), [data]);
  const offline = useMemo(() => runOfflineSeoDiagnostic(data, bangla), [data, bangla]);

  const handleProbe = async () => {
    setProbing(true);
    try {
      const opts = await loadExtensionOptions();
      const status = await probeOfflineSeoBackend(opts.apiUrl);
      setBackendStatus(status);
    } finally {
      setProbing(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#27272A] bg-[#111113] p-4 text-[#FAFAFA] space-y-3">
      <div className="flex items-center justify-between border-b border-[#27272A] pb-2.5">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-emerald-400" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            BANGLISH NORMALIZER &amp; {OFFLINE_MODEL_ID} DIAGNOSTICS
          </span>
        </div>
        <button
          type="button"
          onClick={handleProbe}
          disabled={probing}
          className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[10px] font-semibold text-[#FAFAFA] hover:border-[#3F3F46] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${probing ? "animate-spin" : ""}`} />
          <span>{probing ? "Probing..." : "Probe Backend"}</span>
        </button>
      </div>

      {/* Banglish Normalizer & Bengali Pixel Budget */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#A1A1AA]">
            BCP-47 &amp; Script (banglish-normalizer)
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs font-bold">
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
              {bangla.detected.language}
            </span>
            <span className="text-[#A1A1AA]">script: {bangla.detected.script}</span>
          </div>
          <div className="mt-1.5 text-[10px] text-[#71717A]">
            {bangla.banglishTokens.length > 0
              ? `Canonical Banglish tokens: ${bangla.banglishTokens
                  .map((t) => `${t.raw}→${t.canonical}`)
                  .join(", ")}`
              : "No romanised Banglish tokens detected in active page sample."}
          </div>
          {bangla.mixedScriptWarning && (
            <div className="mt-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">
              {bangla.mixedScriptWarning}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#A1A1AA]">
            Bengali-Aware SERP Pixel Budget
          </div>
          <div className="mt-1 space-y-1 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#A1A1AA]">Title (20px):</span>
              <span className={bangla.titleOverBudget ? "text-rose-400 font-bold" : "text-emerald-400 font-semibold"}>
                {bangla.titlePixelWidth} / {TITLE_PIXEL_LIMIT}px
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A1A1AA]">Meta Desc (14px):</span>
              <span className={bangla.metaDescOverBudget ? "text-rose-400 font-bold" : "text-emerald-400 font-semibold"}>
                {bangla.metaDescPixelWidth} / {META_DESC_PIXEL_LIMIT}px
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Offline seo-studio:9b Diagnostics */}
      <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#A1A1AA]">
            <Cpu className="h-3.5 w-3.5 text-violet-400" />
            <span>Offline Model: {offline.modelId}</span>
          </div>
          <span className="rounded border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-300">
            {offline.provenance} · {offline.targetLanguage}
          </span>
        </div>
        <div className="mt-1.5 text-xs text-[#FAFAFA]">{offline.summary}</div>
        {offline.gaps.length > 0 && (
          <ul className="mt-1.5 list-disc pl-4 text-[10px] text-amber-300 space-y-0.5">
            {offline.gaps.map((gap, idx) => (
              <li key={idx}>{gap}</li>
            ))}
          </ul>
        )}
        {backendStatus && (
          <div className="mt-2 border-t border-[#27272A] pt-1.5 text-[10px] text-[#A1A1AA]">
            Backend <code>/api/ai/offline-seo</code>:{" "}
            {backendStatus.reachable
              ? `online (mode=${backendStatus.mode}, customModel=${backendStatus.customModelConfigured ? "configured" : "deterministic"})`
              : `offline fallback (${backendStatus.error ?? "unreachable"})`}
          </div>
        )}
      </div>
    </div>
  );
}
