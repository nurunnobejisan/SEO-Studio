"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/index";
import { apiErrorMessage } from "@/lib/api";

interface SessionStatus {
  authenticated: boolean;
  principal: { id: string; role: string } | null;
  signInConfigured?: boolean;
}

/** Only relative, same-origin paths are accepted as post-sign-in destinations. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));

  const [token, setToken] = useState("");
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/platform/session", { credentials: "same-origin" });
        const body: unknown = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(apiErrorMessage(body) || "Could not check the current session.");
          return;
        }
        setStatus(body as SessionStatus);
      } catch {
        if (!cancelled) setError("Could not check the current session.");
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const finish = useCallback(() => {
    router.replace(next);
    router.refresh();
  }, [next, router]);

  // A visitor sent here by a 401 CTA expects to land back on the page they
  // were using; do not make them press "Continue" a second time.
  const redirected = useRef(false);
  useEffect(() => {
    if (status?.authenticated && searchParams.get("next") && !redirected.current) {
      redirected.current = true;
      finish();
    }
  }, [status, searchParams, finish]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/platform/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: trimmed }),
      });
      const body: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(apiErrorMessage(body) || `Sign-in failed (${res.status}).`);
      }
      setToken("");
      setStatus(body as SessionStatus);
      finish();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : apiErrorMessage(cause) || "Sign-in failed.");
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/platform/session", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(body) || `Sign-out failed (${res.status}).`);
      }
      setStatus({ authenticated: false, principal: null, signInConfigured: true });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-out failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle>Operator sign in</CardTitle>
        <CardDescription>
          Enter the operator token configured for this deployment. A signed, HttpOnly session cookie will
          authorize browser API calls.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && (
          <p role="alert" aria-live="assertive" className="text-caption text-error-fg">
            {error}
          </p>
        )}
        {checking ? (
          <p className="text-body text-text-muted">Checking session…</p>
        ) : status?.authenticated && status.principal ? (
          <div className="space-y-4">
            <p className="text-body text-text-muted">
              Signed in as <span className="font-semibold text-text">{status.principal.id}</span> (
              {status.principal.role}).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={finish} disabled={busy}>
                Continue
              </Button>
              <Button type="button" variant="secondary" onClick={() => void signOut()} disabled={busy}>
                Sign out
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={signIn} className="space-y-4">
            <Input
              id="operator-token"
              name="token"
              type="password"
              label="Operator token"
              autoComplete="current-password"
              placeholder="Paste PLATFORM_OPERATOR_TOKEN"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              disabled={busy}
              required
            />
            {status?.signInConfigured === false && (
              <p className="text-caption text-text-muted">
                Sign-in is not configured on this deployment. Set{" "}
                <code className="font-mono">PLATFORM_OPERATOR_TOKEN</code> and{" "}
                <code className="font-mono">PLATFORM_SESSION_SECRET</code> on the server.
              </p>
            )}
            <Button type="submit" loading={busy} disabled={!token.trim()}>
              Sign in
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
