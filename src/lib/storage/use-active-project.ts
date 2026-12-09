"use client";

import * as React from "react";
import { ensureDefaultProject, getActiveProjectId } from "./workspace-db";

export function useActiveProjectId(): string | null {
  const [projectId, setProjectId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    void ensureDefaultProject().then((project) => {
      if (alive) setProjectId(getActiveProjectId() ?? project.id);
    });
    const onProjectChange = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: string }>).detail;
      if (detail?.projectId) setProjectId(detail.projectId);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "seo_studio_active_project_v1") setProjectId(event.newValue);
    };
    window.addEventListener("seo-studio-project-change", onProjectChange);
    window.addEventListener("storage", onStorage);
    return () => {
      alive = false;
      window.removeEventListener("seo-studio-project-change", onProjectChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return projectId;
}
