"use client";

import * as React from "react";
import Link from "next/link";
import { InlineAlert } from "@/components/data/InlineAlert";
import { Button } from "@/components/ui/index";
import { isAuthErrorCode } from "@/lib/api";

/** Builds a safe, same-origin sign-in link that returns to the current page. */
export function signInHref(nextPath?: string): string {
  const path = nextPath?.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  return `/sign-in?next=${encodeURIComponent(path)}`;
}

/** Reads the browser path without coupling shared UI to the Next router context. */
export function useCurrentPath(): string {
  const [path, setPath] = React.useState("/");
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setPath(`${window.location.pathname}${window.location.search}`);
  }, []);
  return path;
}

/** Detects 401/403 failures thrown by `apiFetch`, `api`, or platform clients. */
export function isOperatorAuthFailure(cause: unknown): boolean {
  if (!cause || typeof cause !== "object") return false;
  const record = cause as Record<string, unknown>;
  const status = typeof record.status === "number" ? record.status : undefined;
  if (status === undefined) return false;
  const code = typeof record.code === "string" ? record.code : undefined;
  const body = code ? { error: { code } } : (record.body ?? record.error ?? record.json);
  return isAuthErrorCode(status, body);
}

export interface SignInRequiredProps {
  nextPath?: string;
  description?: string;
  onRetry?: () => void;
}

/**
 * Shared 401/403 recovery UI. Every operator-only action uses this component so
 * an auth failure offers a sign-in CTA instead of leaving an indeterminate spinner.
 */
export function SignInRequired({ nextPath, description, onRetry }: SignInRequiredProps) {
  const currentPath = useCurrentPath();
  return (
    <InlineAlert
      variant="error"
      title="Operator sign-in required"
      description={
        description ??
        "This action needs an operator session. Sign in and return here to run it."
      }
      onRetry={onRetry}
      action={
        <Button asChild variant="primary" size="sm" className="min-h-11">
          <Link href={signInHref(nextPath ?? currentPath)}>Sign in as operator to run this</Link>
        </Button>
      }
    />
  );
}
