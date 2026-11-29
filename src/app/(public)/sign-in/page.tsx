"use client";

import { useState } from "react";
import Link from "next/link";
import { apiErrorMessage, postJson } from "@/lib/api";

interface SignInResponse {
  authenticated: boolean;
  principal?: { id: string; role: string } | null;
}

export default function SignInPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await postJson<SignInResponse>("/api/platform/session", { token: token.trim() });
      window.location.assign("/platform");
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sign-in failed. Please try again."));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <nav aria-label="Breadcrumb Navigation" className="flex items-center gap-2 text-caption text-text-muted">
        <Link href="/" className="hover:underline">Home</Link>
        <span>/</span>
        <span className="font-medium text-text">Operator sign in</span>
      </nav>

      <section className="surface-card space-y-5 p-6 md:p-8">
        <header className="space-y-2">
          <h1 className="text-display text-text">Operator sign in</h1>
          <p className="text-body text-text-muted">
            Enter the operator token configured for this deployment. A signed, HTTP-only session cookie
            will be set for browser API calls.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-2" htmlFor="operator-token">
            <span className="text-caption font-medium text-text">Operator token</span>
            <input
              id="operator-token"
              name="token"
              type="password"
              required
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              className="h-10 w-full rounded-sm border border-border bg-surface px-3 text-body text-text outline-none focus:border-brand"
              placeholder="Paste PLATFORM_OPERATOR_TOKEN"
            />
          </label>

          {error ? (
            <p role="alert" aria-live="assertive" className="rounded-sm bg-error-soft px-3 py-2 text-caption text-error-fg">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-sm bg-brand px-4 text-body font-medium text-brand-fg transition-colors hover:bg-brand/90 disabled:opacity-60"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="text-caption text-text-muted">
          Need the console without a token?{" "}
          <Link href="/platform" className="underline">
            Open the Operator Console
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
