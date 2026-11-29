import Link from "next/link";
import { InlineAlert } from "@/components/data/InlineAlert";
import { Button } from "@/components/ui/index";
import { isAuthErrorCode } from "@/lib/api";

/** Builds a safe, same-origin sign-in link that returns to the current page. */
export function signInHref(nextPath?: string): string {
  const path = nextPath?.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
  return `/sign-in?next=${encodeURIComponent(path)}`;
}

export interface SignInRequiredProps {
  nextPath: string;
  description?: string;
  onRetry?: () => void;
}

/**
 * Shared 401/403 recovery UI. Used by the audit flow so an auth failure never
 * leaves an indeterminate "Running" step behind.
 */
export function SignInRequired({ nextPath, description, onRetry }: SignInRequiredProps) {
  return (
    <InlineAlert
      variant="error"
      title="Operator sign-in required"
      description={
        description ??
        "This step needs an operator session. Public mode can run the deterministic crawl and full audit only."
      }
      onRetry={onRetry}
      action={
        <Button asChild variant="primary" size="sm" className="min-h-11">
          <Link href={signInHref(nextPath)}>Sign in as operator to run this</Link>
        </Button>
      }
    />
  );
}
