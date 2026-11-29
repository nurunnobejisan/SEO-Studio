-- SEO Studio v4 — Operator digest preferences (WS1, PR 1d)
-- Migration: 0007_operator_digest.sql
--
-- Per-property, tenant-scoped email digest configuration. The digest itself is
-- generated from the same scope-filtered state the Operator UI reads, so it can
-- never include another tenant's proposals, issues or deployments. Delivery uses
-- the existing side-effect-free client-email compose flow (preview + Gmail /
-- mailto links); no server-side mail provider is assumed.

create table if not exists public.operator_digest_preferences (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.clients(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  enabled boolean not null default false,
  recipients text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, property_id)
);
create index if not exists operator_digest_preferences_scope_idx
  on public.operator_digest_preferences(tenant_id, property_id);
alter table public.operator_digest_preferences enable row level security;
create policy tenant_isolation on public.operator_digest_preferences
  for all to authenticated
  using (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_digest_preferences.property_id
      and p.client_id = operator_digest_preferences.tenant_id))
  with check (tenant_id = public.jwt_tenant_id() and exists (
    select 1 from public.properties p
    where p.id = operator_digest_preferences.property_id
      and p.client_id = operator_digest_preferences.tenant_id));

drop trigger if exists touch_updated_at on public.operator_digest_preferences;
create trigger touch_updated_at before update on public.operator_digest_preferences
  for each row execute function public.touch_updated_at();
