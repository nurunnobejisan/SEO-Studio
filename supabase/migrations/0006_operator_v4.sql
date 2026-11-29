-- SEO Studio v4 — Operator Loop durable state (WS1, PR 1a)
-- Migration: 0006_operator_v4.sql
--
-- Durable, tenant-scoped tables for the SEO operator loop
-- (watch → detect → triage → draft fix → approve → deploy → re-verify →
-- measure → learn). Replaces the per-instance Map/NDJSON state described in
-- docs/adr/ADR-v4-00-roadmap.md §3.
--
-- Operator decisions recorded in ADR §2.2 (2026-11-29):
--   tenant_id   = public.clients.id  (NOT an opaque org key)
--   property_id = public.properties.id, with properties.client_id = tenant_id
--   enforced in every RLS policy and re-checked by the application layer.
--   The session principal (platform/types.ts Principal.organizationId) maps to
--   a tenant through public.client_members.
--
-- Every operator table carries (tenant_id, property_id), a composite index on
-- both + created_at desc, and RLS. The app role is `authenticated`; the
-- service-role key is restricted to admin migrations/backfills and must never
-- be used in request paths (ADR §2.2).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- helper ---

-- Tenant claim accessor. The verified session JWT must carry
-- `tenant_id` = public.clients.id. No claim → NULL → every policy denies.
create or replace function public.jwt_tenant_id() returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id', '')::uuid;
$$;

-- ------------------------------------------------------- client members ---
-- Maps a verified session principal (Principal.organizationId) to a tenant
-- (public.clients.id). Used to mint tenant_id claims and for admin lookups.
create table if not exists public.client_members (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  organization_id text not null,
  role text not null default 'operator' check (role in ('owner', 'operator', 'viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, client_id)
);
create index if not exists client_members_client_idx on public.client_members(client_id);
alter table public.client_members enable row level security;
create policy client_members_tenant_select on public.client_members
  for select to authenticated
  using (client_id = public.jwt_tenant_id());

-- ---------------------------------------------------- operator schedules ---
create table if not exists public.operator_schedules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  target_url text not null default '',
  cron text not null,
  preset text,
  enabled boolean not null default false,
  autopilot_policy jsonb not null default '{"enabled":false,"maxRisk":"low"}'::jsonb,
  last_run_at timestamptz,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, preset)
);
create index if not exists operator_schedules_scope_idx
  on public.operator_schedules(tenant_id, property_id, created_at desc);
alter table public.operator_schedules enable row level security;
create policy tenant_isolation on public.operator_schedules
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_schedules.property_id and p.client_id = operator_schedules.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_schedules.property_id and p.client_id = operator_schedules.tenant_id));

-- ------------------------------------------------------------ operator runs
-- One row per materialized operator-loop run. batch_id is the idempotency key
-- for a due minute: the unique constraint makes overlapping ticks produce
-- exactly one run per (tenant, property, batch).
create table if not exists public.operator_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  schedule_id uuid references public.operator_schedules(id) on delete set null,
  status text not null default 'queued' check (status in (
    'queued', 'scanning', 'triaging', 'drafting', 'awaiting_approval',
    'deploying', 'verifying', 'measuring', 'completed', 'failed')),
  stage text not null default '',
  cursor jsonb not null default '{}'::jsonb,
  batch_id text,
  lease_owner text,
  lease_until timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, batch_id)
);
create index if not exists operator_runs_scope_idx
  on public.operator_runs(tenant_id, property_id, created_at desc);
alter table public.operator_runs enable row level security;
create policy tenant_isolation on public.operator_runs
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_runs.property_id and p.client_id = operator_runs.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_runs.property_id and p.client_id = operator_runs.tenant_id));

-- ---------------------------------------------------------- healing issues
create table if not exists public.healing_issues (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  issue_key text not null,
  category text not null default '',
  risk text not null default 'low' check (risk in ('low', 'medium', 'high')),
  status text not null default 'open' check (status in ('open', 'fixed', 'reopened', 'dismissed')),
  evidence jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, issue_key)
);
create index if not exists healing_issues_scope_idx
  on public.healing_issues(tenant_id, property_id, created_at desc);
alter table public.healing_issues enable row level security;
create policy tenant_isolation on public.healing_issues
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = healing_issues.property_id and p.client_id = healing_issues.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = healing_issues.property_id and p.client_id = healing_issues.tenant_id));

-- ----------------------------------------------------------- fix proposals
-- Backs ApprovalQueue. `status` keeps the ADR values plus `auto_approved` so a
-- proposal records the auto-pilot decision it actually received (ADR §3 lists
-- only draft|pending|approved|rejected|edited; the extra state is intentional).
create table if not exists public.fix_proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  issue_id uuid references public.healing_issues(id) on delete set null,
  patch_id text not null default '',
  target_url text not null default '',
  triage jsonb not null default '{}'::jsonb,
  diff jsonb not null default '[]'::jsonb,
  risk text not null default 'low' check (risk in ('low', 'medium', 'high')),
  rationale text not null default '',
  evidence_urls text[] not null default '{}',
  status text not null default 'pending' check (status in (
    'draft', 'pending', 'approved', 'rejected', 'edited', 'auto_approved')),
  human_edited boolean not null default false,
  note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fix_proposals_scope_idx
  on public.fix_proposals(tenant_id, property_id, created_at desc);
alter table public.fix_proposals enable row level security;
create policy tenant_isolation on public.fix_proposals
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = fix_proposals.property_id and p.client_id = fix_proposals.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = fix_proposals.property_id and p.client_id = fix_proposals.tenant_id));

-- ---------------------------------------------------------------- approvals
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  proposal_id uuid not null references public.fix_proposals(id) on delete cascade,
  decision text not null check (decision in ('pending', 'approved', 'rejected', 'edited', 'auto_approved')),
  decided_by text not null default '',
  decided_at timestamptz,
  comment text not null default '',
  edited_diff jsonb,
  policy_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists approvals_scope_idx
  on public.approvals(tenant_id, property_id, created_at desc);
alter table public.approvals enable row level security;
create policy tenant_isolation on public.approvals
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = approvals.property_id and p.client_id = approvals.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = approvals.property_id and p.client_id = approvals.tenant_id));

-- --------------------------------------------------------- training triples
-- WS1 PR 1c. Reject/edit decisions append exactly one raw, estimated triple per
-- (proposal, decision). Studio JSONL captures stay in the existing store; this
-- table is the durable, tenant-scoped path for operator learning.
create table if not exists public.training_triples (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  proposal_id uuid references public.fix_proposals(id) on delete set null,
  issue_id uuid references public.healing_issues(id) on delete set null,
  idempotency_key text not null default '',
  source text not null default 'operator' check (source in ('operator', 'studio')),
  decision text check (decision in ('rejected', 'edited', 'approved')),
  url text not null default '',
  audit jsonb not null default '{}'::jsonb,
  expert_fix jsonb not null default '{}'::jsonb,
  quality text not null default 'raw' check (quality in ('raw', 'reviewed', 'gold')),
  provenance text not null default 'estimated' check (provenance in ('measured', 'estimated', 'unavailable', 'simulated')),
  consent boolean not null default true,
  human_reviewed boolean not null default false,
  content_hash text not null default '',
  pack text not null default '',
  page_type text not null default '',
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, proposal_id, decision),
  unique (tenant_id, property_id, idempotency_key)
);
create index if not exists training_triples_scope_idx
  on public.training_triples(tenant_id, property_id, captured_at desc);
alter table public.training_triples enable row level security;
create policy tenant_isolation on public.training_triples
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = training_triples.property_id and p.client_id = training_triples.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = training_triples.property_id and p.client_id = training_triples.tenant_id));

-- -------------------------------------------------------- rollback snapshots
create table if not exists public.rollback_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  patch_id text not null default '',
  target_url text not null,
  platform text not null,
  version integer not null,
  snapshot jsonb not null default '{}'::jsonb,
  reason text not null default 'pre-deploy snapshot',
  created_at timestamptz not null default now(),
  unique (tenant_id, property_id, target_url, version)
);
create index if not exists rollback_snapshots_scope_idx
  on public.rollback_snapshots(tenant_id, property_id, created_at desc);
alter table public.rollback_snapshots enable row level security;
create policy tenant_isolation on public.rollback_snapshots
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = rollback_snapshots.property_id and p.client_id = rollback_snapshots.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = rollback_snapshots.property_id and p.client_id = rollback_snapshots.tenant_id));

-- --------------------------------------------------------------- deployments
create table if not exists public.deployments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  approval_id uuid references public.approvals(id) on delete set null,
  cms_target text not null default '',
  snapshot_id uuid references public.rollback_snapshots(id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'deployed', 'failed', 'rolled_back')),
  applied integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  idempotency_key text,
  deployed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, idempotency_key)
);
create index if not exists deployments_scope_idx
  on public.deployments(tenant_id, property_id, created_at desc);
alter table public.deployments enable row level security;
create policy tenant_isolation on public.deployments
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = deployments.property_id and p.client_id = deployments.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = deployments.property_id and p.client_id = deployments.tenant_id));

-- -------------------------------------------------------- deployment outcomes
create table if not exists public.deployment_outcomes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deployment_id uuid not null references public.deployments(id) on delete cascade,
  change_id text not null default '',
  outcome_id uuid,
  before_window jsonb not null default '{}'::jsonb,
  after_window jsonb not null default '{}'::jsonb,
  measured_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, property_id, deployment_id, change_id)
);
create index if not exists deployment_outcomes_scope_idx
  on public.deployment_outcomes(tenant_id, property_id, created_at desc);
alter table public.deployment_outcomes enable row level security;
create policy tenant_isolation on public.deployment_outcomes
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = deployment_outcomes.property_id and p.client_id = deployment_outcomes.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = deployment_outcomes.property_id and p.client_id = deployment_outcomes.tenant_id));

-- ----------------------------------------------------------- operator events
-- Append-only audit stream. Insert + select policies only: RLS makes update /
-- delete impossible for the app role even if a code path tries.
create table if not exists public.operator_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  type text not null,
  level text not null default 'info' check (level in ('info', 'warning', 'error')),
  message text not null default '',
  actor text not null default '',
  patch_id text,
  target_url text,
  at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists operator_events_scope_idx
  on public.operator_events(tenant_id, property_id, created_at desc);
alter table public.operator_events enable row level security;
create policy operator_events_tenant_insert on public.operator_events
  for insert to authenticated
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_events.property_id and p.client_id = operator_events.tenant_id));
create policy operator_events_tenant_select on public.operator_events
  for select to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_events.property_id and p.client_id = operator_events.tenant_id));
-- Belt and braces: even the service role should not rewrite history.
revoke update, delete on public.operator_events from authenticated, anon;

-- ------------------------------------------------------------- updated_at ---
create or replace function public.touch_updated_at() returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'operator_schedules', 'operator_runs', 'healing_issues',
    'fix_proposals', 'training_triples', 'deployments'
  ]
  loop
    execute format(
      'drop trigger if exists touch_updated_at on public.%I;
       create trigger touch_updated_at before update on public.%I
       for each row execute function public.touch_updated_at();',
      tbl, tbl
    );
  end loop;
end;
$$;

-- ---------------------------------------------------- atomic lease claim ---
-- WS1 PR 1b. The signed tick calls this ONCE per due schedule. It atomically
-- claims the schedule (only if enabled and the previous lease expired) and
-- inserts the resumable run row. The unique (tenant_id, property_id, batch_id)
-- constraint makes two overlapping ticks with the same batch produce exactly
-- one run. Restricted to service_role: the claim is a system/cron operation,
-- not something a tenant request should be able to trigger.
create or replace function public.operator_acquire_lease(
  p_tenant uuid,
  p_property uuid,
  p_schedule uuid,
  p_batch text,
  p_owner text,
  p_until timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update public.operator_schedules s
     set lease_owner = p_owner,
         lease_until = p_until,
         updated_at = now()
   where s.id = p_schedule
     and s.tenant_id = p_tenant
     and s.property_id = p_property
     and s.enabled
     and (s.lease_until is null or s.lease_until <= now())
   returning s.id into v_id;

  if v_id is null then
    return null;
  end if;

  insert into public.operator_runs (
    tenant_id, property_id, schedule_id, batch_id, status, stage,
    cursor, lease_owner, lease_until, started_at
  ) values (
    p_tenant, p_property, p_schedule, p_batch, 'queued', 'scan',
    jsonb_build_object('batchId', p_batch), p_owner, p_until, now()
  )
  on conflict (tenant_id, property_id, batch_id) do nothing
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.operator_acquire_lease(uuid, uuid, uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.operator_acquire_lease(uuid, uuid, uuid, text, text, timestamptz)
  to service_role;
