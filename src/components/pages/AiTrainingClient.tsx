"use client";

import * as React from "react";
import { apiErrorMessage } from "@/lib/api";
import { AlertTriangle, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { DataTable, KpiTile, PageHeader } from "@/components/data/index";
import { Reveal, Spotlight, Stagger, StaggerItem } from "@/components/motion";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  SelectField,
  SelectItem,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
  Textarea,
  toast,
} from "@/components/ui/index";
import type { FeedbackCategory, TrainingChangeEntry } from "@/core/training-feedback";
import { TASKS_CONFIG } from "@/tasks/tasks.config";

interface TrainingRule {
  id: string;
  taskId: string | null;
  title: string;
  ruleText: string;
  active: boolean;
  createdAt: string;
}

export function AiTrainingClient() {
  const [rules, setRules] = React.useState<TrainingRule[]>([]);
  const [history, setHistory] = React.useState<TrainingChangeEntry[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [search, setSearch] = React.useState("");
  const [selectedRule, setSelectedRule] = React.useState<TrainingRule | null>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [authorName, setAuthorName] = React.useState("");
  const [category, setCategory] = React.useState<FeedbackCategory>("seo");
  const [taskId, setTaskId] = React.useState("all");
  const [feedbackText, setFeedbackText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [sampleDraft, setSampleDraft] = React.useState(
    "Experience best price guaranteed accommodations with unlimited luxury suites near downtown attractions."
  );

  function toggleRuleActive(ruleId: string, nextActive: boolean) {
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, active: nextActive } : r))
    );
    toast.info(nextActive ? "Guardrail enabled for session" : "Guardrail paused for session");
  }

  const activeRules = React.useMemo(
    () => rules.filter((r) => r.active),
    [rules]
  );

  const flaggedTerms = React.useMemo(() => {
    const basePatterns = ["best price guaranteed", "cheapest", "unlimited", "world-class", "#1"];
    const dynamicWords = activeRules
      .flatMap((r) => {
        const quoted = r.ruleText.match(/"([^"]+)"/g) ?? [];
        return quoted.map((q) => q.replace(/"/g, "").toLowerCase());
      })
      .filter((w) => w.length >= 3);
    const terms = Array.from(new Set([...basePatterns, ...dynamicWords]));
    return terms.filter((term) => sampleDraft.toLowerCase().includes(term));
  }, [activeRules, sampleDraft]);

  async function loadAll() {
    setLoading(true);
    try {
      const trainRes = await fetch("/api/ai-training", { cache: "no-store" });
      if (trainRes.ok) {
        const json = (await trainRes.json()) as {
          rules?: TrainingRule[];
          history?: TrainingChangeEntry[];
        };
        setRules(json.rules ?? []);
        setHistory(json.history ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    void loadAll();
  }, []);

  async function handleSubmitRule(e: React.FormEvent) {
    e.preventDefault();
    if (!authorName.trim() || !feedbackText.trim()) {
      toast.error("Enter your name and rule description.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ai-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          authorName: authorName.trim(),
          category,
          feedbackText: feedbackText.trim(),
          taskId: category === "seo" && taskId !== "all" ? taskId : undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        rules?: TrainingRule[];
        history?: TrainingChangeEntry[];
      };
      if (!res.ok) throw new Error(apiErrorMessage(json) || "Could not save rule.");
      if (json.rules) setRules(json.rules);
      if (json.history) setHistory(json.history);
      setFeedbackText("");
      setCreateOpen(false);
      toast.success("Training rule saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRevert(historyId: string) {
    setSaving(true);
    try {
      const res = await fetch("/api/ai-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revert", historyId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        rules?: TrainingRule[];
        history?: TrainingChangeEntry[];
      };
      if (res.ok) {
        if (json.rules) setRules(json.rules);
        if (json.history) setHistory(json.history);
        toast.success("Change reverted");
      }
    } finally {
      setSaving(false);
    }
  }

  const filteredRules = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.ruleText.toLowerCase().includes(q) ||
        (r.taskId ?? "").toLowerCase().includes(q)
    );
  }, [rules, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Training Rules"
        description="Manage agency guardrails, brand standards, and workflow prompts."
        primaryAction={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreateOpen(true)}>
            Add rule
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiTile label="Total rules" value={rules.length} />
        <KpiTile label="Active rules" value={activeRules.length} />
        <KpiTile label="Change log entries" value={history.length} />
      </div>

      {/* Animated Brand Guardrail Cards & Violations Preview */}
      {!loading && rules.length > 0 && (
        <Reveal className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-heading text-text">Brand Guardrail Rules</h2>
              <span className="text-caption text-text-muted">Toggle switches to test rule enforcement</span>
            </div>
            <Stagger className="grid gap-3 sm:grid-cols-2">
              {filteredRules.slice(0, 6).map((rule, idx) => (
                <StaggerItem key={rule.id} index={idx}>
                  <Card className="h-full overflow-hidden">
                    <Spotlight className="flex h-full flex-col justify-between gap-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedRule(rule)}
                          className="text-left"
                        >
                          <p className="text-body font-semibold text-text hover:text-link">
                            {rule.title}
                          </p>
                          <Badge variant="outline" className="mt-1">
                            {rule.taskId || "Global"}
                          </Badge>
                        </button>
                        <Switch
                          checked={rule.active}
                          onCheckedChange={(checked) => toggleRuleActive(rule.id, checked)}
                          aria-label={`Toggle ${rule.title}`}
                        />
                      </div>
                      <p className="line-clamp-2 text-caption text-text-muted">
                        {rule.ruleText}
                      </p>
                    </Spotlight>
                  </Card>
                </StaggerItem>
              ))}
            </Stagger>
          </div>

          <Card className="glass-surface h-fit lg:col-span-5">
            <CardHeader>
              <div className="flex items-center gap-2">
                {flaggedTerms.length > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-warning-fg" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-success-fg" aria-hidden="true" />
                )}
                <div>
                  <CardTitle>Guardrail Violations Inspector</CardTitle>
                  <CardDescription>
                    Highlights superlative or restricted copy inline against active rules
                  </CardDescription>
                </div>
              </div>
              <Badge variant={flaggedTerms.length > 0 ? "warning" : "success"} dot>
                {flaggedTerms.length > 0 ? `${flaggedTerms.length} flagged` : "Compliant"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                label="Test draft copy"
                rows={3}
                value={sampleDraft}
                onChange={(e) => setSampleDraft(e.target.value)}
              />
              <div
                className="rounded-md border border-border bg-surface-2/60 p-3 text-body leading-relaxed text-text"
                role="status"
                aria-live="polite"
              >
                {flaggedTerms.length === 0 ? (
                  <span>{sampleDraft}</span>
                ) : (
                  sampleDraft
                    .split(new RegExp(`(${flaggedTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi"))
                    .map((part, idx) => {
                      const isMatch = flaggedTerms.some(
                        (t) => t.toLowerCase() === part.toLowerCase()
                      );
                      return isMatch ? (
                        <mark
                          key={idx}
                          className="guardrail-underline-pulse rounded-sm bg-error-soft px-1 font-medium text-error-fg"
                        >
                          {part}
                        </mark>
                      ) : (
                        <span key={idx}>{part}</span>
                      );
                    })
                )}
              </div>
            </CardContent>
          </Card>
        </Reveal>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-heading text-text">Active &amp; Archived Rules</h2>
        <div className="w-full sm:w-64">
          <Input
            type="search"
            placeholder="Search rules..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter training rules"
          />
            </div>
          </div>

          <DataTable
            data={filteredRules}
            loading={loading}
            emptyTitle="No training rules configured"
            emptyDescription="Add a custom SEO rule or brand voice guideline to shape generated copy."
            onRowClick={(row) => setSelectedRule(row)}
            columns={[
              { accessorKey: "title", header: "Title" },
              {
                accessorKey: "taskId",
                header: "Scope",
                cell: ({ row }) => (
                  <Badge variant="neutral">{row.original.taskId || "Global"}</Badge>
                ),
              },
              {
                accessorKey: "createdAt",
                header: "Updated",
                cell: ({ row }) => (
                  <span className="nums text-text-muted">
                    {new Date(row.original.createdAt).toLocaleDateString()}
                  </span>
                ),
              },
              {
                accessorKey: "active",
                header: "Status",
                cell: ({ row }) => (
                  <Badge variant={row.original.active ? "success" : "neutral"} dot>
                    {row.original.active ? "Active" : "Inactive"}
                  </Badge>
                ),
              },
            ]}
          />

          {history.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-heading text-text">Change History</h2>
              <DataTable
                data={history}
                enableColumnVisibility={false}
                columns={[
                  { accessorKey: "authorName", header: "Author" },
                  {
                    accessorKey: "category",
                    header: "Category",
                    cell: ({ row }) => <Badge variant="outline">{row.original.category}</Badge>,
                  },
                  { accessorKey: "summary", header: "Summary" },
                  {
                    id: "revert",
                    header: "Action",
                    cell: ({ row }) => (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={saving}
                        icon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => void handleRevert(row.original.id)}
                      >
                        Revert
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          )}

      {/* Rule Details Sheet */}
      <Sheet open={Boolean(selectedRule)} onOpenChange={(open) => !open && setSelectedRule(null)}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>{selectedRule?.title}</SheetTitle>
            <SheetDescription>Scope: {selectedRule?.taskId || "Global"}</SheetDescription>
          </SheetHeader>
          {selectedRule && (
            <div className="space-y-4 p-5">
              <Badge variant={selectedRule.active ? "success" : "neutral"} dot>
                {selectedRule.active ? "Active" : "Inactive"}
              </Badge>
              <p className="max-w-[72ch] text-body text-text">{selectedRule.ruleText}</p>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Add Rule Sheet */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Add Training Rule</SheetTitle>
            <SheetDescription>Applied automatically during prompt synthesis and audit validation.</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSubmitRule} className="space-y-4 p-5">
            <Input
              label="Author Name"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Operator name"
            />
            <SelectField
              label="Category"
              value={category}
              onValueChange={(val) => setCategory(val as FeedbackCategory)}
            >
              <SelectItem value="seo">SEO Rule</SelectItem>
              <SelectItem value="design">Workspace Preference</SelectItem>
            </SelectField>
            {category === "seo" && (
              <SelectField label="Target Task Scope" value={taskId} onValueChange={setTaskId}>
                <SelectItem value="all">Global (All Tasks)</SelectItem>
                {TASKS_CONFIG.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectField>
            )}
            <Textarea
              label="Rule Guidance"
              rows={5}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Always preserve the configured brand suffix and omit discount claims..."
            />
            <SheetFooter className="border-t-0 px-0 pt-2">
              <Button type="submit" variant="primary" loading={saving}>
                Save rule
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
