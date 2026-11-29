"use client";

import * as React from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button, toast } from "@/components/ui/index";
import { copyToClipboard } from "@/lib/clipboard";

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string = "text/plain;charset=utf-8"
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ToolOutputActions({
  content,
  filename,
  mimeType = "text/plain;charset=utf-8",
  copyLabel = "Copy",
  downloadLabel = "Download",
  disabled = false,
}: {
  content: string;
  filename: string;
  mimeType?: string;
  copyLabel?: string;
  downloadLabel?: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = React.useState(false);

  async function handleCopy() {
    if (!content || disabled) return;
    if (!(await copyToClipboard(content))) {
      toast.error("Clipboard access unavailable");
      return;
    }
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 1800);
  }

  function handleDownload() {
    if (!content || disabled) return;
    downloadTextFile(content, filename, mimeType);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || !content}
        onClick={() => void handleCopy()}
        icon={
          copied ? (
            <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )
        }
      >
        {copied ? "Copied" : copyLabel}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || !content}
        onClick={handleDownload}
        icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        {downloadLabel}
      </Button>
    </div>
  );
}
