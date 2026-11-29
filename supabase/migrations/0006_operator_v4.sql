-- SEO Studio v4 / WS1 — Durable SEO Operator state
-- Migration: 0006_operator_v4.sql
--
-- Tenant identity (ADR-v4-00 §2.2): tenant_id = public.clients.id, mapped from
-- the verified Principal.organizationId. property_id = public.properties.id.
-- Every row carries both ids and is constrained to properties.client_id = tenant_id.
-- RLS policies read the tenant_id claim from the operator's JWT; the service
-- role is reserved for migrations/backfills, never for request paths.
--
-- All tables are append-mostly. operator_events is append-only: the app role is
-- granted INSERT + SELECT only, so a compromised request cannot rewrite history.

-- ─── Claim helper ─────────────────────────────────────────────────────────────

create or replace function public.operator_claim_tenant()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'tenant_id', '')::uuid;
$$;

-- ─── Principal → tenant membership ───────────────────────────────────────────
-- ADR-v4-00 §2.2 decision: the verified session's `Principal.organizationId`
-- (an opaque org key such as `org_demo`, or a client UUID) maps to a tenant via
-- this table. `client_id` is public.clients.id and is the value carried in the
-- JWT `tenant_id` claim and on every operator row.

create table if not exists public.client_members (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  organization_id text not null,
  role text not null default 'operator' check (role in ('owner', 'operator', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, client_id)
);

create index if not exists client_members_tenant_idx
  on public.client_members(client_id, created_at desc);

alter table public.client_members enable row level security;

create policy client_members_scope on public.client_members
  for all to authenticated
  using (client_id = public.operator_claim_tenant())
  with check (client_id = public.operator_claim_tenant());

-- ─── Tenant/property consistency guard ───────────────────────────────────────

create or replace function public.assert_operator_scope()
returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1 from public.properties p
    where p.id = new.property_id and p.client_id = new.tenant_id
  ) then
    raise exception 'property_id % does not belong to tenant_id %', new.property_id, new.tenant_id;
  end if;
  return new;
end;
$$;

-- ─── Shared columns ──────────────────────────────────────────────────────────
--
-- Every table below has: id, tenant_id, property_id, created_at, updated_at,
-- index (tenant_id, property_id, created_at desc), RLS + scope policy, and the
-- consistency trigger. The scopes are repeated explicitly so this migration is
-- self-contained and readable in a migration runner.

-- Schedules: one watched property per preset, autopilot off by default.
create table if not exists public.operator_schedules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  target_url text not null,
  cron text not null,
  preset text,
  enabled boolean not null default false,
  autopilot_policy jsonb not null default '{"enabled":false,"maxRisk":"low"}'::jsonb,
  last_run_at timestamptz,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, target_url),
  unique (tenant_id, property_id, preset)
);

create index if not exists operator_schedules_scope_idx
  on public.operator_schedules(tenant_id, property_id, created_at desc);

alter table public.operator_schedules enable row level security;

create policy operator_schedules_scope on public.operator_schedules
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger operator_schedules_scope_guard
  before insert or update on public.operator_schedules
  for each row execute function public.assert_operator_scope();

-- Resumable runs: one row per (batch, idempotency key), leased per tick.
create table if not exists public.operator_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  schedule_id uuid references public.operator_schedules(id) on delete set null,
  batch_id text not null,
  idempotency_key text not null,
  status text not null default 'queued'
    check (status in (
      'queued', 'scanning', 'triaging', 'drafting', 'awaiting_approval',
      'deploying', 'verifying', 'measuring', 'completed', 'failed'
    )),
  stage text,
  cursor jsonb not null default '{}'::jsonb,
  lease_owner text,
  lease_until timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, batch_id, idempotency_key)
);

create index if not exists operator_runs_scope_idx
  on public.operator_runs(tenant_id, property_id, created_at desc);

alter table public.operator_runs enable row level security;

create policy operator_runs_scope on public.operator_runs
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger operator_runs_scope_guard
  before insert or update on public.operator_runs
  for each row execute function public.assert_operator_scope();

-- Durable issue tracker: duplicates collapse to one row per property/key.
create table if not exists public.healing_issues (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  issue_key text not null,
  category text not null,
  risk text not null check (risk in ('low', 'medium', 'high')),
  status text not null default 'open'
    check (status in ('open', 'fixed', 'reopened', 'dismissed')),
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

create policy healing_issues_scope on public.healing_issues
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger healing_issues_scope_guard
  before insert or update on public.healing_issues
  for each row execute function public.assert_operator_scope();

-- Human-readable fix proposals awaiting approval.
create table if not exists public.fix_proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  issue_id uuid references public.healing_issues(id) on delete set null,
  patch_id text not null,
  diff jsonb not null default '[]'::jsonb,
  risk text not null check (risk in ('low', 'medium', 'high')),
  rationale text not null default '',
  evidence_urls text[] not null default '{}',
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'approved', 'rejected', 'edited')),
  human_edited boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fix_proposals_scope_idx
  on public.fix_proposals(tenant_id, property_id, created_at desc);

alter table public.fix_proposals enable row level security;

create policy fix_proposals_scope on public.fix_proposals
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger fix_proposals_scope_guard
  before insert or update on public.fix_proposals
  for each row execute function public.assert_operator_scope();

-- Decisions: auto_approved carries a policy snapshot; manual ones carry an actor.
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  proposal_id uuid not null references public.fix_proposals(id) on delete cascade,
  decision text not null default 'pending'
    check (decision in ('pending', 'approved', 'rejected', 'edited', 'auto_approved')),
  decided_by text,
  decided_at timestamptz,
  comment text,
  edited_diff jsonb,
  policy_snapshot jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, proposal_id)
);

create index if not exists approvals_scope_idx
  on public.approvals(tenant_id, property_id, created_at desc);

alter table public.approvals enable row level security;

create policy approvals_scope on public.approvals
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger approvals_scope_guard
  before insert or update on public.approvals
  for each row execute function public.assert_operator_scope();

-- Exact pre-deploy snapshots; one-call rollback resolves by snapshot_id.
create table if not exists public.rollback_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  patch_id text not null,
  target_url text not null,
  platform text not null,
  version integer not null,
  snapshot jsonb not null,
  reason text not null default 'pre-deploy snapshot',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id, target_url, version)
);

create index if not exists rollback_snapshots_scope_idx
  on public.rollback_snapshots(tenant_id, property_id, created_at desc);

alter table public.rollback_snapshots enable row level security;

create policy rollback_snapshots_scope on public.rollback_snapshots
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger rollback_snapshots_scope_guard
  before insert or update on public.rollback_snapshots
  for each row execute function public.assert_operator_scope();

-- Deployment attempts, idempotent per (tenant, key) so a retried tick cannot double-deploy.
create table if not exists public.deployments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  approval_id uuid references public.approvals(id) on delete set null,
  cms_target text not null,
  snapshot_id uuid references public.rollback_snapshots(id) on delete set null,
  status text not null default 'queued'
    check (status in ('queued', 'deployed', 'failed', 'rolled_back')),
  applied integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  idempotency_key text not null,
  deployed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, idempotency_key)
);

create index if not exists deployments_scope_idx
  on public.deployments(tenant_id, property_id, created_at desc);

alter table public.deployments enable row level security;

create policy deployments_scope on public.deployments
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger deployments_scope_guard
  before insert or update on public.deployments
  for each row execute function public.assert_operator_scope();

-- Outcome windows linked to a deployment. Pure measurement functions unchanged.
create table if not exists public.deployment_outcomes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deployment_id uuid not null references public.deployments(id) on delete cascade,
  change_id text not null,
  outcome_id text,
  before_window jsonb not null default '{}'::jsonb,
  after_window jsonb not null default '{}'::jsonb,
  measured_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, deployment_id, change_id)
);

create index if not exists deployment_outcomes_scope_idx
  on public.deployment_outcomes(tenant_id, property_id, created_at desc);

alter table public.deployment_outcomes enable row level security;

create policy deployment_outcomes_scope on public.deployment_outcomes
  for all to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  )
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger deployment_outcomes_scope_guard
  before insert or update on public.deployment_outcomes
  for each row execute function public.assert_operator_scope();

-- Append-only event log: no UPDATE/DELETE grant for the app role.
create table if not exists public.operator_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  run_id uuid references public.operator_runs(id) on delete set null,
  type text not null,
  level text not null default 'info' check (level in ('info', 'warning', 'error')),
  message text not null,
  actor text,
  at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists operator_events_scope_idx
  on public.operator_events(tenant_id, property_id, created_at desc);

alter table public.operator_events enable row level security;

create policy operator_events_scope on public.operator_events
  for select to authenticated
  using (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create policy operator_events_insert on public.operator_events
  for insert to authenticated
  with check (
    tenant_id = public.operator_claim_tenant()
    and exists (
      select 1 from public.properties p
      where p.id = property_id and p.client_id = tenant_id
    )
  );

create trigger operator_events_scope_guard
  before insert on public.operator_events
  for each row execute function public.assert_operator_scope();

-- ─── Grants ───────────────────────────────────────────────────────────────────

grant select, insert, update, delete on
  public.client_members,
  public.operator_schedules,
  public.operator_runs,
  public.healing_issues,
  public.fix_proposals,
  public.approvals,
  public.rollback_snapshots,
  public.deployments,
  public.deployment_outcomes
  to authenticated;

grant select, insert on public.operator_events to authenticated;
revoke update, delete on public.operator_events from authenticated, anon;

-- ─── Atomic lease acquisition (used by the signed tick endpoint) ─────────────

create or replace function public.operator_acquire_lease(
  p_tenant uuid,
  p_property uuid,
  p_schedule uuid,
  p_owner text,
  p_until timestamptz,
  p_batch text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run uuid;
begin
  -- Claim only a schedule that is enabled and whose lease has expired.
  update public.operator_schedules s
     set lease_owner = p_owner,
         lease_until = p_until,
         updated_at = now()
   where s.id = p_schedule
     and s.tenant_id = p_tenant
     and s.property_id = p_property
     and s.enabled
     and (s.lease_until is null or s.lease_until <= now())
   returning s.id into v_run;

  if v_run is null then
    return null;
  end if;

  insert into public.operator_runs (
    tenant_id, property_id, schedule_id, batch_id, idempotency_key,
    status, stage, cursor, lease_owner, lease_until, started_at
  ) values (
    p_tenant, p_property, p_schedule, p_batch, p_idempotency_key,
    'queued', 'scanning', '{}'::jsonb, p_owner, p_until, now()
  )
  on conflict (tenant_id, batch_id, idempotency_key) do nothing
  returning id into v_run;

  return v_run;
end;
$$;

revoke all on function public.operator_acquire_lease(uuid, uuid, uuid, text, timestamptz, text, text) from public;
grant execute on function public.operator_acquire_lease(uuid, uuid, uuid, text, timestamptz, text, text) to authenticated;
