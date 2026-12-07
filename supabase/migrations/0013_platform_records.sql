create table if not exists public.platform_records (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  collection text not null
    check (collection in ('audit_log', 'deployments', 'credentials', 'patches', 'snapshots')),
  record_key text not null check (length(btrim(record_key)) > 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, collection, record_key)
);

create index if not exists platform_records_read_idx
  on public.platform_records(workspace_id, collection, created_at);

create or replace function public.set_platform_record_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists platform_record_updated_at on public.platform_records;
create trigger platform_record_updated_at
  before update on public.platform_records
  for each row execute function public.set_platform_record_updated_at();

alter table public.platform_records enable row level security;

drop policy if exists platform_records_select_member on public.platform_records;
create policy platform_records_select_member on public.platform_records
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists platform_records_insert_editor on public.platform_records;
create policy platform_records_insert_editor on public.platform_records
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[]));

drop policy if exists platform_records_update_editor on public.platform_records;
create policy platform_records_update_editor on public.platform_records
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[]))
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[]));

drop policy if exists platform_records_delete_editor on public.platform_records;
create policy platform_records_delete_editor on public.platform_records
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[]));

grant select, insert, update, delete on public.platform_records to authenticated;

create or replace function public.prevent_platform_audit_log_mutation()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if old.collection = 'audit_log' then
    raise exception 'platform audit log records are append-only'
      using errcode = '55000';
  end if;
  return old;
end;
$$;

drop trigger if exists platform_audit_log_immutable on public.platform_records;
create trigger platform_audit_log_immutable
  before update or delete on public.platform_records
  for each row execute function public.prevent_platform_audit_log_mutation();
