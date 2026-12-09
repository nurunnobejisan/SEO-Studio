"use client";

import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "./WorkspaceContext";
import {
  createProject,
  deleteProject,
  ensureDefaultProject,
  getActiveProjectId,
  setActiveProjectId,
  workspaceDb,
  type WorkspaceProject,
} from "@/lib/storage/workspace-db";

export function LocalProjectSwitcher({ inverted = false, compact = false }: { inverted?: boolean; compact?: boolean }) {
  const { selectProperty } = useWorkspace();
  const projects = useLiveQuery(() => workspaceDb.projects.orderBy("name").toArray(), [], []);
  const [activeId, setActiveId] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    void ensureDefaultProject().then((project) => setActiveId(project.id));
  }, []);

  const active = projects.find((project) => project.id === activeId) ?? projects[0];

  const activate = React.useCallback((project: WorkspaceProject) => {
    setActiveId(project.id);
    setActiveProjectId(project.id);
    selectProperty({ name: project.name, brand: project.name, city: "", state: "", url: project.domain });
    window.dispatchEvent(new CustomEvent("seo-studio-project-change", { detail: { projectId: project.id } }));
  }, [selectProperty]);

  const create = async () => {
    const name = window.prompt("Name your project", "New project")?.trim();
    if (!name) return;
    setBusy(true);
    try {
      const project = await createProject({ name });
      activate(project);
    } finally {
      setBusy(false);
    }
  };

  const rename = async () => {
    if (!active) return;
    const name = window.prompt("Rename project", active.name)?.trim();
    if (!name || name === active.name) return;
    await workspaceDb.projects.update(active.id, { name, updatedAt: new Date().toISOString() });
  };

  const remove = async () => {
    if (!active || projects.length <= 1) return;
    if (!window.confirm(`Delete “${active.name}” and its saved workspace data? This cannot be undone.`)) return;
    await deleteProject(active.id);
    const nextId = getActiveProjectId();
    const next = await workspaceDb.projects.get(nextId ?? "");
    if (next) activate(next);
  };

  return (
    <div className="flex items-center gap-1.5">
      <label className="sr-only" htmlFor="local-project-switcher">Active project</label>
      <div className="relative min-w-0 flex-1">
        <select
          id="local-project-switcher"
          value={active?.id ?? ""}
          onChange={(event) => {
            const selected = projects.find((project) => project.id === event.target.value);
            if (selected) activate(selected);
          }}
          className={`h-9 w-full appearance-none rounded-sm border py-1 pl-2.5 pr-8 text-caption font-medium ${inverted ? "border-sidebar-active bg-sidebar-active/70 text-sidebar-text" : "border-border bg-surface text-text"}`}
        >
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 opacity-60" aria-hidden="true" />
      </div>
      {!compact && <>
        <Button variant="ghost" size="icon" aria-label="Create project" title="Create project" disabled={busy} onClick={() => void create()}>
          <FolderPlus className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Rename project" title="Rename project" disabled={!active} onClick={() => void rename()}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Delete project" title="Delete project" disabled={projects.length <= 1} onClick={() => void remove()}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </>}
    </div>
  );
}
