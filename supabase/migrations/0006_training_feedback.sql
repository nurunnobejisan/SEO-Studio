-- Durable storage for Train AI feedback history and workspace design settings (Phase: serverless hardening).
-- src/core/training-feedback.ts keeps an in-memory copy as the no-Supabase dev
-- fallback; when SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are set, every write
-- is awaited through to these tables so separate serverless instances converge
-- instead of drifting apart.

create table if not exists public.training_change_history (
  id uuid primary key,
  author_name text not null default '',
  category text not null check (category in ('seo', 'design', 'blocked')),
  request_text text not null default '',
  status text not null check (status in ('applied', 'blocked', 'reverted')),
  summary text not null default '',
  before_value text,
  after_value text,
  rule_id uuid,
  reverted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists training_change_history_created_idx
  on public.training_change_history(created_at desc);

alter table public.training_change_history enable row level security;

create table if not exists public.design_settings (
  id text primary key default 'global',
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.design_settings enable row level security;
