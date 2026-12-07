-- Workspace-scoped audit storage and the shared page snapshot contract.
-- audit_crawl_runs is intentionally distinct from the legacy crawl_runs table.

create extension if not exists "pgcrypto";

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists workspace_members_user_idx
  on public.workspace_members(user_id, workspace_id);

create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 160),
  url text not null check (url ~ '^https?://'),
  hostname text not null check (length(btrim(hostname)) > 0),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, url)
);

create table if not exists public.audit_crawl_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  site_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'completed', 'failed', 'cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  score numeric(5, 2) check (score between 0 and 100),
  pillar_scores jsonb not null default '{}'::jsonb
    check (jsonb_typeof(pillar_scores) = 'object'),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, site_id) references public.sites(workspace_id, id) on delete cascade,
  check (completed_at is null or started_at is not null)
);

create index if not exists audit_crawl_runs_site_created_idx
  on public.audit_crawl_runs(site_id, created_at desc);

create table if not exists public.page_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  site_id uuid not null,
  crawl_run_id uuid not null,
  page_url text not null check (page_url ~ '^https?://'),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  source text not null default 'crawl' check (source in ('crawl', 'rollback')),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, site_id) references public.sites(workspace_id, id) on delete cascade,
  foreign key (workspace_id, crawl_run_id)
    references public.audit_crawl_runs(workspace_id, id) on delete cascade
);

create index if not exists page_snapshots_site_created_idx
  on public.page_snapshots(site_id, created_at desc);
create index if not exists page_snapshots_run_created_idx
  on public.page_snapshots(crawl_run_id, created_at desc);

create table if not exists public.audit_issues (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  site_id uuid not null,
  crawl_run_id uuid not null,
  page_snapshot_id uuid,
  issue_key text not null check (length(btrim(issue_key)) > 0),
  category text not null
    check (category in ('metadata', 'content', 'media', 'technical', 'accessibility', 'schema', 'hospitality')),
  severity text not null check (severity in ('critical', 'high', 'medium', 'low', 'info')),
  status text not null default 'open' check (status in ('open', 'resolved', 'ignored')),
  issue jsonb not null check (jsonb_typeof(issue) = 'object'),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (workspace_id, id),
  unique (workspace_id, crawl_run_id, issue_key),
  foreign key (workspace_id, site_id) references public.sites(workspace_id, id) on delete cascade,
  foreign key (workspace_id, crawl_run_id)
    references public.audit_crawl_runs(workspace_id, id) on delete cascade,
  foreign key (workspace_id, page_snapshot_id)
    references public.page_snapshots(workspace_id, id) on delete restrict
);

create index if not exists audit_issues_site_created_idx
  on public.audit_issues(site_id, created_at desc);
create index if not exists audit_issues_run_severity_idx
  on public.audit_issues(crawl_run_id, severity);

create table if not exists public.cms_patch_revisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  site_id uuid not null,
  crawl_run_id uuid not null,
  issue_id uuid,
  page_snapshot_id uuid not null,
  previous_snapshot_id uuid,
  revision integer not null check (revision > 0),
  target_url text not null check (target_url ~ '^https?://'),
  platform text not null check (platform in ('wordpress', 'shopify', 'webflow', 'custom')),
  patch jsonb not null check (jsonb_typeof(patch) = 'object'),
  status text not null default 'queued'
    check (status in ('queued', 'deployed', 'failed', 'rolled_back')),
  deployed_at timestamptz,
  rolled_back_at timestamptz,
  rollback_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (site_id, target_url, revision),
  foreign key (workspace_id, site_id) references public.sites(workspace_id, id) on delete cascade,
  foreign key (workspace_id, crawl_run_id)
    references public.audit_crawl_runs(workspace_id, id) on delete cascade,
  foreign key (workspace_id, issue_id) references public.audit_issues(workspace_id, id) on delete restrict,
  foreign key (workspace_id, page_snapshot_id)
    references public.page_snapshots(workspace_id, id) on delete restrict,
  foreign key (workspace_id, previous_snapshot_id)
    references public.page_snapshots(workspace_id, id) on delete restrict,
  check ((status = 'rolled_back') = (rolled_back_at is not null)),
  check (status <> 'rolled_back' or previous_snapshot_id is not null)
);

create index if not exists cms_patch_revisions_site_created_idx
  on public.cms_patch_revisions(site_id, created_at desc);

create table if not exists public.workspace_audit_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (length(btrim(action)) > 0),
  resource_type text not null check (length(btrim(resource_type)) > 0),
  resource_id uuid,
  reason text not null default '',
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists workspace_audit_log_scope_idx
  on public.workspace_audit_log(workspace_id, created_at desc);
