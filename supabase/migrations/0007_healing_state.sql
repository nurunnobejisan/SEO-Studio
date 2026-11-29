-- Durable storage for the healing scheduler and approval queue (Phase 4/5 state).
-- healing/scheduler.ts and healing/approval.ts keep module-local Maps as the
-- no-Supabase dev fallback; serverless hosts inject the Supabase-backed stores
-- from src/lib/healing-supabase.ts so schedules, queued scan jobs and pending
-- approvals survive across serverless instances. All writes are awaited.

create table if not exists public.healing_scan_schedules (
  id text primary key,
  target_url text not null,
  cron text not null,
  enabled boolean not null default true,
  last_run_at timestamptz
);

alter table public.healing_scan_schedules enable row level security;

create table if not exists public.healing_scan_jobs (
  id text primary key,
  schedule_id text references public.healing_scan_schedules(id) on delete set null,
  target_url text not null,
  trigger text not null check (trigger in ('cron', 'webhook', 'manual')),
  due_at timestamptz not null default now()
);

create index if not exists healing_scan_jobs_due_idx
  on public.healing_scan_jobs(due_at asc);

alter table public.healing_scan_jobs enable row level security;

create table if not exists public.healing_approval_requests (
  id text primary key,
  patch_id text not null,
  target_url text not null,
  triage jsonb not null default '{}'::jsonb,
  diff jsonb not null default '[]'::jsonb,
  status text not null check (status in ('pending', 'approved', 'rejected', 'auto_approved')),
  reason text not null default '',
  note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists healing_approval_requests_status_idx
  on public.healing_approval_requests(status, created_at desc);

alter table public.healing_approval_requests enable row level security;
