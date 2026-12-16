"use client";

import * as React from "react";

export type ProvenanceTag = "measured" | "estimated" | "unavailable";

export interface ActiveAuditContext {
  url: string;
  domain: string;
  cms: string;
  crawledAt: string;
  title: string;
  metaDescription: string;
  canonical: string;
  headings: Array<{ level: number; text: string }>;
  jsonLdTypes: string[];
  missingEntities: string[];
  auditFindings: Array<{ id: string; title: string; severity: string; fix: string; provenance: ProvenanceTag }>;
  provenanceMap: Record<string, ProvenanceTag>;
}

const STORAGE_KEY = "seo-studio:active-context";

interface AuditBusValue {
  context: ActiveAuditContext | null;
  setContext: (next: ActiveAuditContext | null) => void;
}

const AuditBusContext = React.createContext<AuditBusValue>({
  context: null,
  setContext: () => {},
});

export function AuditBusProvider({ children }: { children: React.ReactNode }) {
  const [context, setContextState] = React.useState<ActiveAuditContext | null>(null);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setContextState(JSON.parse(raw) as ActiveAuditContext);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setContext = React.useCallback((next: ActiveAuditContext | null) => {
    setContextState(next);
    try {
      if (next) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  return <AuditBusContext.Provider value={{ context, setContext }}>{children}</AuditBusContext.Provider>;
}

export function useAuditBus(): AuditBusValue {
  return React.useContext(AuditBusContext);
}
