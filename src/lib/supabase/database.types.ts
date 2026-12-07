export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type CmsPlatform = "wordpress" | "shopify" | "webflow" | "custom";
export type PlatformCollection =
  | "audit_log"
  | "deployments"
  | "credentials"
  | "patches"
  | "snapshots";

type Table<Row extends Record<string, unknown>, Required extends keyof Row = never> = {
  Row: Row;
  Insert: (Pick<Row, Required> & Partial<Omit<Row, Required>>) & Record<string, unknown>;
  Update: Partial<Row> & Record<string, unknown>;
  Relationships: [];
};

interface WorkspaceRow extends Record<string, unknown> {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
}

interface PlatformRecordRow extends Record<string, unknown> {
  workspace_id: string;
  collection: PlatformCollection;
  record_key: string;
  payload: Json;
  created_at: string;
  updated_at: string;
}

interface WorkspaceMemberRow extends Record<string, unknown> {
  workspace_id: string;
  user_id: string;
  role: "owner" | "admin" | "editor" | "viewer";
  created_at: string;
}

interface SiteRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  name: string;
  url: string;
  hostname: string;
  metadata: Json;
  created_at: string;
  updated_at: string;
}

interface AuditCrawlRunRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  site_id: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  started_at: string | null;
  completed_at: string | null;
  score: number | null;
  pillar_scores: Json;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

interface PageSnapshotRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  site_id: string;
  crawl_run_id: string;
  page_url: string;
  snapshot: Json;
  source: "crawl" | "rollback";
  captured_at: string;
  created_at: string;
}

interface AuditIssueRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  site_id: string;
  crawl_run_id: string;
  page_snapshot_id: string | null;
  issue_key: string;
  category: "metadata" | "content" | "media" | "technical" | "accessibility" | "schema" | "hospitality";
  severity: "critical" | "high" | "medium" | "low" | "info";
  status: "open" | "resolved" | "ignored";
  issue: Json;
  created_at: string;
  resolved_at: string | null;
}

interface CmsPatchRevisionRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  site_id: string;
  crawl_run_id: string;
  issue_id: string | null;
  page_snapshot_id: string;
  previous_snapshot_id: string | null;
  revision: number;
  target_url: string;
  platform: CmsPlatform;
  patch: Json;
  status: "queued" | "deployed" | "failed" | "rolled_back";
  deployed_at: string | null;
  rolled_back_at: string | null;
  rollback_reason: string | null;
  rollback_snapshot_id: string | null;
  created_by: string | null;
  created_at: string;
}

interface WorkspaceAuditLogRow extends Record<string, unknown> {
  id: string;
  workspace_id: string;
  actor_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  reason: string;
  metadata: Json;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      workspaces: Table<WorkspaceRow, "owner_id" | "name" | "slug">;
      workspace_members: Table<WorkspaceMemberRow, "workspace_id" | "user_id" | "role">;
      sites: Table<SiteRow, "workspace_id" | "name" | "url" | "hostname">;
      audit_crawl_runs: Table<AuditCrawlRunRow, "workspace_id" | "site_id">;
      page_snapshots: Table<
        PageSnapshotRow,
        "workspace_id" | "site_id" | "crawl_run_id" | "page_url" | "snapshot"
      >;
      audit_issues: Table<
        AuditIssueRow,
        "workspace_id" | "site_id" | "crawl_run_id" | "issue_key" | "category" | "severity" | "issue"
      >;
      cms_patch_revisions: Table<
        CmsPatchRevisionRow,
        | "workspace_id"
        | "site_id"
        | "crawl_run_id"
        | "page_snapshot_id"
        | "revision"
        | "target_url"
        | "platform"
        | "patch"
      >;
      workspace_audit_log: Table<
        WorkspaceAuditLogRow,
        "workspace_id" | "action" | "resource_type"
      >;
      platform_records: Table<
        PlatformRecordRow,
        "workspace_id" | "collection" | "record_key" | "payload"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      is_workspace_member: { Args: { ws_id: string }; Returns: boolean };
      has_workspace_role: {
        Args: { ws_id: string; allowed_roles: string[] };
        Returns: boolean;
      };
      get_audit_diff: {
        Args: { p_run_a: string; p_run_b: string };
        Returns: Json;
      };
      rollback_cms_patch: {
        Args: { p_patch_id: string; p_reason: string };
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
