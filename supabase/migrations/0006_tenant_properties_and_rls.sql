-- W0.3: Multi-tenant isolation (`tenant_id` scoping + Row-Level Security)
-- Adds active organization membership resolution for Supabase Auth JWTs,
-- adds `tenant_id` to `clients` and `properties`, replaces global unique
-- constraints with tenant-scoped uniqueness, and enables fail-closed RLS.

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  organization_id text not null,
  role text not null default 'viewer' check (role in ('viewer', 'specialist', 'admin')),
  status text not null default 'active' check (status in ('active', 'invited', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, organization_id)
);

create index if not exists idx_org_memberships_user_status
  on public.organization_memberships (user_id, status);

create index if not exists idx_org_memberships_org
  on public.organization_memberships (organization_id);

alter table public.organization_memberships enable row level security;

drop policy if exists "org_memberships_read_own" on public.organization_memberships;
create policy "org_memberships_read_own"
  on public.organization_memberships
  for select
  to authenticated
  using (auth.uid() = user_id and status = 'active');

drop policy if exists "org_memberships_service_role_all" on public.organization_memberships;
create policy "org_memberships_service_role_all"
  on public.organization_memberships
  for all
  to service_role
  using (true)
  with check (true);

-- Tenant scoping on clients
alter table public.clients
  add column if not exists tenant_id text not null default 'default';

alter table public.clients drop constraint if exists clients_name_key;
drop index if exists clients_name_key;

create unique index if not exists clients_tenant_id_name_key
  on public.clients (tenant_id, name);

create index if not exists idx_clients_tenant_id
  on public.clients (tenant_id);

alter table public.clients enable row level security;

drop policy if exists "clients_tenant_isolation" on public.clients;
create policy "clients_tenant_isolation"
  on public.clients
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_memberships om
      where om.user_id = auth.uid()
        and om.organization_id = public.clients.tenant_id
        and om.status = 'active'
    )
    or (auth.jwt() -> 'app_metadata' ->> 'organization_id') = public.clients.tenant_id
  )
  with check (
    exists (
      select 1
      from public.organization_memberships om
      where om.user_id = auth.uid()
        and om.organization_id = public.clients.tenant_id
        and om.status = 'active'
    )
    or (auth.jwt() -> 'app_metadata' ->> 'organization_id') = public.clients.tenant_id
  );

drop policy if exists "clients_service_role_all" on public.clients;
create policy "clients_service_role_all"
  on public.clients
  for all
  to service_role
  using (true)
  with check (true);

-- Tenant scoping on properties
alter table public.properties
  add column if not exists tenant_id text not null default 'default';

alter table public.properties drop constraint if exists properties_name_city_state_key;
drop index if exists properties_name_city_state_key;

create unique index if not exists properties_tenant_id_name_city_state_key
  on public.properties (tenant_id, name, city, state);

create index if not exists idx_properties_tenant_id
  on public.properties (tenant_id);

alter table public.properties enable row level security;

drop policy if exists "properties_tenant_isolation" on public.properties;
create policy "properties_tenant_isolation"
  on public.properties
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_memberships om
      where om.user_id = auth.uid()
        and om.organization_id = public.properties.tenant_id
        and om.status = 'active'
    )
    or (auth.jwt() -> 'app_metadata' ->> 'organization_id') = public.properties.tenant_id
  )
  with check (
    exists (
      select 1
      from public.organization_memberships om
      where om.user_id = auth.uid()
        and om.organization_id = public.properties.tenant_id
        and om.status = 'active'
    )
    or (auth.jwt() -> 'app_metadata' ->> 'organization_id') = public.properties.tenant_id
  );

drop policy if exists "properties_service_role_all" on public.properties;
create policy "properties_service_role_all"
  on public.properties
  for all
  to service_role
  using (true)
  with check (true);
