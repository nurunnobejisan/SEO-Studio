-- Workspace membership is the single authorization boundary for Track 1 data.

create or replace function public.is_workspace_member(ws_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.workspace_members wm
     where wm.workspace_id = ws_id
       and wm.user_id = auth.uid()
  );
$$;

create or replace function public.has_workspace_role(ws_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.workspace_members wm
     where wm.workspace_id = ws_id
       and wm.user_id = auth.uid()
       and wm.role = any (allowed_roles)
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public, anon;
revoke all on function public.has_workspace_role(uuid, text[]) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.has_workspace_role(uuid, text[]) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.sites enable row level security;
alter table public.audit_crawl_runs enable row level security;
alter table public.page_snapshots enable row level security;
alter table public.audit_issues enable row level security;
alter table public.cms_patch_revisions enable row level security;
alter table public.workspace_audit_log enable row level security;

drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member on public.workspaces
  for select to authenticated
  using (owner_id = auth.uid() or public.is_workspace_member(id));

drop policy if exists workspaces_insert_owner on public.workspaces;
create policy workspaces_insert_owner on public.workspaces
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists workspaces_update_manager on public.workspaces;
create policy workspaces_update_manager on public.workspaces
  for update to authenticated
  using (
    owner_id = auth.uid()
    or public.has_workspace_role(id, array['owner', 'admin']::text[])
  )
  with check (
    owner_id = auth.uid()
    or public.has_workspace_role(id, array['owner', 'admin']::text[])
  );

drop policy if exists workspaces_delete_manager on public.workspaces;
create policy workspaces_delete_manager on public.workspaces
  for delete to authenticated
  using (
    owner_id = auth.uid()
    or public.has_workspace_role(id, array['owner', 'admin']::text[])
  );

drop policy if exists workspace_members_select_member on public.workspace_members;
create policy workspace_members_select_member on public.workspace_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_workspace_member(workspace_id)
    or exists (
      select 1
        from public.workspaces w
       where w.id = workspace_members.workspace_id
         and w.owner_id = auth.uid()
    )
  );

drop policy if exists workspace_members_insert_manager on public.workspace_members;
create policy workspace_members_insert_manager on public.workspace_members
  for insert to authenticated
  with check (
    (
      user_id = auth.uid()
      and role = 'owner'
      and exists (
        select 1
          from public.workspaces w
         where w.id = workspace_members.workspace_id
           and w.owner_id = auth.uid()
      )
    )
    or (
      role <> 'owner'
      and public.has_workspace_role(workspace_id, array['admin']::text[])
    )
    or public.has_workspace_role(workspace_id, array['owner']::text[])
  );

drop policy if exists workspace_members_update_owner on public.workspace_members;
create policy workspace_members_update_owner on public.workspace_members
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner']::text[]))
  with check (public.has_workspace_role(workspace_id, array['owner']::text[]));

drop policy if exists workspace_members_delete_manager on public.workspace_members;
create policy workspace_members_delete_manager on public.workspace_members
  for delete to authenticated
  using (
    public.has_workspace_role(workspace_id, array['owner']::text[])
    or (
      role <> 'owner'
      and public.has_workspace_role(workspace_id, array['admin']::text[])
    )
  );

grant select, insert, delete on public.workspaces to authenticated;
grant update (name, slug) on public.workspaces to authenticated;
grant select, insert, delete on public.workspace_members to authenticated;
grant update (role) on public.workspace_members to authenticated;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['sites', 'audit_crawl_runs', 'page_snapshots', 'audit_issues', 'cms_patch_revisions']
  loop
    execute format('drop policy if exists %I on public.%I', 'workspace_select_member', tbl);
    execute format(
      'create policy workspace_select_member on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))',
      tbl
    );
    execute format('drop policy if exists %I on public.%I', 'workspace_insert_editor', tbl);
    execute format(
      'create policy workspace_insert_editor on public.%I for insert to authenticated with check (public.has_workspace_role(workspace_id, array[''owner'', ''admin'', ''editor'']::text[]))',
      tbl
    );
    execute format('drop policy if exists %I on public.%I', 'workspace_update_editor', tbl);
    execute format(
      'create policy workspace_update_editor on public.%I for update to authenticated using (public.has_workspace_role(workspace_id, array[''owner'', ''admin'', ''editor'']::text[])) with check (public.has_workspace_role(workspace_id, array[''owner'', ''admin'', ''editor'']::text[]))',
      tbl
    );
    execute format('drop policy if exists %I on public.%I', 'workspace_delete_manager', tbl);
    execute format(
      'create policy workspace_delete_manager on public.%I for delete to authenticated using (public.has_workspace_role(workspace_id, array[''owner'', ''admin'']::text[]))',
      tbl
    );
  end loop;
end;
$$;

grant select, insert, update, delete on
  public.sites,
  public.audit_crawl_runs,
  public.page_snapshots,
  public.audit_issues,
  public.cms_patch_revisions
to authenticated;

drop policy if exists workspace_audit_log_select_member on public.workspace_audit_log;
create policy workspace_audit_log_select_member on public.workspace_audit_log
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists workspace_audit_log_insert_editor on public.workspace_audit_log;
create policy workspace_audit_log_insert_editor on public.workspace_audit_log
  for insert to authenticated
  with check (
    public.has_workspace_role(workspace_id, array['owner', 'admin', 'editor']::text[])
    and (actor_id is null or actor_id = auth.uid())
  );

grant select, insert on public.workspace_audit_log to authenticated;
revoke update, delete, truncate on public.workspace_audit_log from authenticated, anon;
