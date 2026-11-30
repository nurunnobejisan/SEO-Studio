"use client";

import * as React from "react";

export interface OperatorSessionSnapshot {
  checked: boolean;
  authenticated: boolean;
}

/**
 * Shared, read-only operator session probe for both shells. Sign-in state is
 * never assumed: until `/api/platform/session` answers, the UI stays in the
 * signed-out presentation with a working sign-in link.
 */
export function useOperatorSession(): OperatorSessionSnapshot {
  const [session, setSession] = React.useState<OperatorSessionSnapshot>({
    checked: false,
    authenticated: false,
  });

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/platform/session", { signal: controller.signal, credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { authenticated?: boolean };
        setSession({ checked: true, authenticated: Boolean(json.authenticated) });
      })
      .catch(() => {
        // A failed probe is reported as signed out; the sign-in CTA still works.
      });
    return () => controller.abort();
  }, []);

  return session;
}
