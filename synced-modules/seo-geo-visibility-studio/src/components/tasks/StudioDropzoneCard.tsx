'use client';

import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Loader2,
  Trash2,
} from 'lucide-react';

function formatFileSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function StudioDropzoneCard({
  stepNumber,
  label,
  subtitle,
  acceptLabel,
  accept = '.xlsx,.xls,.csv',
  multiple = false,
  badgeClassName,
  icon,
  required,
  file,
  fileCount = 0,
  loading,
  progressPct = null,
  statusText,
  completedFilename,
  onSelectFile,
  onSelectFiles,
  onClear,
  onDownloadOutput,
}: {
  stepNumber: string;
  label: string;
  subtitle: string;
  acceptLabel: string;
  accept?: string;
  multiple?: boolean;
  badgeClassName: string;
  icon: React.ReactNode;
  required?: boolean;
  file: File | null;
  fileCount?: number;
  loading?: boolean;
  progressPct?: number | null;
  statusText?: string | null;
  completedFilename?: string | null;
  onSelectFile?: (file: File) => void;
  onSelectFiles?: (files: File[]) => void;
  onClear: () => void;
  onDownloadOutput?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isReady = Boolean(completedFilename);

  function dispatchFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    if (onSelectFiles) {
      onSelectFiles(arr);
    } else if (onSelectFile && arr[0]) {
      onSelectFile(arr[0]);
    }
  }

  return (
    <motion.div
      whileHover={loading ? undefined : { y: -4, transition: { type: 'spring', stiffness: 360, damping: 24 } }}
      whileTap={loading ? undefined : { scale: 0.99 }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        dispatchFiles(e.dataTransfer.files);
      }}
      onClick={() => !loading && inputRef.current?.click()}
      className={`group relative flex min-h-[245px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border-2 p-5 transition-colors duration-300 sm:p-6 ${
        loading
          ? 'cursor-wait border-brand/70 bg-brand-50/40 shadow-md'
          : isReady
            ? 'border-brand bg-brand-50 shadow-md'
            : isDragging
              ? 'scale-[1.02] border-brand bg-brand-50/60 shadow-lg'
              : 'border-dashed border-slate-200 bg-white hover:border-brand hover:shadow-card'
      }`}
    >
      {/* Top Progress Bar while Loading */}
      {loading && (
        <div className="absolute top-0 right-0 left-0 h-1.5 overflow-hidden bg-slate-200">
          {typeof progressPct === 'number' ? (
            <div
              className="h-full bg-brand transition-all duration-200"
              style={{ width: `${Math.max(8, Math.min(100, progressPct))}%` }}
            />
          ) : (
            <div className="animate-progress-indeterminate h-full rounded-full bg-brand" />
          )}
        </div>
      )}

      {/* Top Header */}
      <div className="mb-3 flex w-full items-center justify-between">
        <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">
          Step {stepNumber}
        </span>
        {loading ? (
          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-brand">
            {typeof progressPct === 'number' ? `${Math.round(progressPct)}%` : 'Running'}
          </span>
        ) : required ? (
          <span className="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            Core Step
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
            AI / GEO
          </span>
        )}
      </div>

      {/* Center Drop Target */}
      <div className="my-auto flex flex-col items-center py-2 text-center">
        {loading ? (
          <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-brand shadow-inner">
            <span className="animate-pulse-ring absolute inset-0 rounded-2xl border-2 border-brand/60" />
            <Loader2 className="h-7 w-7 animate-spin" />
          </div>
        ) : isReady ? (
          <motion.div
            initial={{ scale: 0.6, rotate: -15 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 18 }}
            className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-white shadow-glow"
          >
            <CheckCircle2 className="h-7 w-7" />
          </motion.div>
        ) : (
          <div
            className={`mb-3 flex h-14 w-14 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 ${badgeClassName}`}
          >
            {icon}
          </div>
        )}

        <h3 className="font-display mb-1 text-base font-bold text-slate-900">{label}</h3>

        {loading ? (
          <p className="max-w-[215px] text-xs font-medium text-slate-600">
            {statusText || 'Processing & validating...'}
          </p>
        ) : (file || fileCount > 0) && isReady ? (
          <div className="mt-1 max-w-full rounded-lg border border-brand/30 bg-white px-3 py-1.5 shadow-sm">
            <p
              className="max-w-[190px] truncate text-xs font-semibold text-slate-800"
              title={completedFilename ?? file?.name ?? ''}
            >
              {completedFilename ?? file?.name}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-brand-dark">
              {fileCount > 1
                ? `${fileCount} files merged • Ready`
                : `${formatFileSize(file?.size ?? 0)} • Ready`}
            </p>
          </div>
        ) : (
          <p className="max-w-[215px] text-xs leading-relaxed text-slate-500">{subtitle}</p>
        )}
      </div>

      {/* Footer Actions */}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
        <span className="truncate rounded border border-slate-200/60 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-400">
          {acceptLabel}
        </span>

        {isReady && !loading ? (
          <div className="flex shrink-0 items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
            {onDownloadOutput && (
              <button
                type="button"
                onClick={onDownloadOutput}
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                .xlsx
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (inputRef.current) inputRef.current.value = '';
                onClear();
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-500 transition-colors hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        ) : (
          <span className="flex shrink-0 items-center gap-1 font-semibold text-slate-800 transition-all group-hover:translate-x-0.5 group-hover:text-brand-dark">
            {loading ? 'Working...' : 'Browse'} <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        disabled={loading}
        onChange={(e) => dispatchFiles(e.target.files)}
      />
    </motion.div>
  );
}
