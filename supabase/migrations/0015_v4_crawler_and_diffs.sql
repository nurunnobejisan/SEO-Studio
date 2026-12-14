-- v4.0 Autonomous Multi-Page Site Crawler & Historical Diff Engine

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique,
  default_vertical_mode text not null default 'auto' check (default_vertical_mode in ('auto', 'universal', 'hotel')),
  crawl_config jsonb not null default '{"maxUrls": 250, "concurrency": 4}'::jsonb,
  local_inference_consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crawl_runs (
  run_id text primary key,
  property_id uuid not null references public.properties(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  pages_crawled integer not null default 0,
  health_score numeric(5,2),
  graph_summary jsonb not null default '{}'::jsonb
);

create table if not exists public.page_audits (
  id uuid primary key default gen_random_uuid(),
  run_id text not null references public.crawl_runs(run_id) on delete cascade,
  url text not null,
  canonical_url text,
  status_code integer not null,
  depth integer not null default 0,
  inbound_links integer not null default 0,
  outbound_links integer not null default 0,
  score numeric(5,2) not null default 0,
  issues_json jsonb not null default '[]'::jsonb,
  provenance_summary jsonb not null default '{"measured": 0, "estimated": 0, "unavailable": 0}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_diffs (
  id uuid primary key default gen_random_uuid(),
  run_id text not null references public.crawl_runs(run_id) on delete cascade,
  prev_run_id text not null references public.crawl_runs(run_id) on delete cascade,
  new_issues_count integer not null default 0,
  resolved_issues_count integer not null default 0,
  score_delta numeric(6,2) not null default 0,
  regressions_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_crawl_runs_property on public.crawl_runs(property_id, started_at desc);
create index if not exists idx_page_audits_run on public.page_audits(run_id);
create index if not exists idx_audit_diffs_run on public.audit_diffs(run_id);
