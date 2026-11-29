"use client";

import * as React from "react";

/**
 * True when the browser has a valid operator session (or local dev auth).
 * Client components use this to hide the trained client roster from signed-out
 * visitors — the roster is only ever returned by operator-protected routes.
 */
export function useOperatorSignedIn(): boolean {
  const [signedIn, setSignedIn] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetch("/api/platform/session", { cache: "no-store" })
      .then(async (res) =>
        res.ok
          ? ((await res.json()) as { authenticated?: boolean; devAuth?: boolean })
          : null,
      )
      .then((session) => {
        if (active) setSignedIn(Boolean(session?.authenticated || session?.devAuth));
      })
      .catch(() => {
        if (active) setSignedIn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return signedIn;
}
