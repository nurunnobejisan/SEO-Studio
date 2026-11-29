-- v2 WP6 follow-up (D-045): durable adapter telemetry.
-- Only task/provider/mode, gate failure codes, latency and shadow agreement
-- are stored. Prompts, completions, URLs and tenant ids are never written.
-- RLS with no policies: only the service-role key used by the app can read it.

create table if not exists public.adapter_gate_metrics (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('gate', 'latency', 'shadow')),
  task text not null,
  provider text not null,
  mode text not null,
  failures text[] not null default '{}',
  latency_ms integer,
  agree boolean
);

create index if not exists adapter_gate_metrics_recent_idx
  on public.adapter_gate_metrics (created_at desc);

create index if not exists adapter_gate_metrics_task_provider_idx
  on public.adapter_gate_metrics (task, provider, created_at desc);

alter table public.adapter_gate_metrics enable row level security;
