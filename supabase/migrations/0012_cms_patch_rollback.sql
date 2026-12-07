alter table public.cms_patch_revisions
  add column if not exists rollback_snapshot_id uuid;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'cms_patch_revisions_rollback_snapshot_fk'
       and conrelid = 'public.cms_patch_revisions'::regclass
  ) then
    alter table public.cms_patch_revisions
      add constraint cms_patch_revisions_rollback_snapshot_fk
      foreign key (workspace_id, rollback_snapshot_id)
      references public.page_snapshots(workspace_id, id)
      on delete restrict;
  end if;
end;
$$;

-- State changes are only allowed through the authorization-checked RPC.
revoke update on public.cms_patch_revisions from authenticated;

create or replace function public.rollback_cms_patch(p_patch_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_patch public.cms_patch_revisions%rowtype;
  v_previous_snapshot public.page_snapshots%rowtype;
  v_rollback_snapshot_id uuid;
  v_rolled_back_at timestamptz;
begin
  begin
    if auth.uid() is null then
      raise exception 'authentication required'
        using errcode = '42501';
    end if;

    if p_reason is null or length(btrim(p_reason)) = 0 or length(p_reason) > 500 then
      raise exception 'rollback reason must contain 1 to 500 characters'
        using errcode = '22023';
    end if;

    select *
      into v_patch
      from public.cms_patch_revisions
     where id = p_patch_id
     for update;
    if not found then
      raise exception 'CMS patch not found or not authorized'
        using errcode = '42501';
    end if;

    if not public.is_workspace_member(v_patch.workspace_id)
       or not public.has_workspace_role(
         v_patch.workspace_id,
         array['owner', 'admin', 'editor']::text[]
       ) then
      raise exception 'workspace access denied'
        using errcode = '42501';
    end if;

    if v_patch.status = 'rolled_back' then
      return jsonb_build_object(
        'patch_id', v_patch.id,
        'status', v_patch.status,
        'rollback_snapshot_id', v_patch.rollback_snapshot_id,
        'restored_snapshot_id', v_patch.previous_snapshot_id,
        'rolled_back_at', v_patch.rolled_back_at,
        'already_rolled_back', true
      );
    end if;

    if v_patch.status <> 'deployed' then
      raise exception 'only deployed CMS patches can be rolled back'
        using errcode = '55000';
    end if;

    if v_patch.previous_snapshot_id is null then
      raise exception 'CMS patch has no prior snapshot to restore'
        using errcode = '55000';
    end if;

    select *
      into v_previous_snapshot
      from public.page_snapshots
     where id = v_patch.previous_snapshot_id
       and workspace_id = v_patch.workspace_id
       and site_id = v_patch.site_id
       and page_url = v_patch.target_url;
    if not found then
      raise exception 'prior page snapshot is unavailable'
        using errcode = '55000';
    end if;

    v_rolled_back_at := now();
    insert into public.page_snapshots (
      workspace_id,
      site_id,
      crawl_run_id,
      page_url,
      snapshot,
      source,
      captured_at
    ) values (
      v_patch.workspace_id,
      v_patch.site_id,
      v_patch.crawl_run_id,
      v_patch.target_url,
      v_previous_snapshot.snapshot,
      'rollback',
      v_rolled_back_at
    )
    returning id into v_rollback_snapshot_id;

    update public.cms_patch_revisions
       set status = 'rolled_back',
           rollback_snapshot_id = v_rollback_snapshot_id,
           rolled_back_at = v_rolled_back_at,
           rollback_reason = btrim(p_reason)
     where id = v_patch.id
       and workspace_id = v_patch.workspace_id
       and status = 'deployed';

    if not found then
      raise exception 'CMS patch state changed during rollback'
        using errcode = '40001';
    end if;

    insert into public.workspace_audit_log (
      workspace_id,
      actor_id,
      action,
      resource_type,
      resource_id,
      reason,
      metadata,
      created_at
    ) values (
      v_patch.workspace_id,
      auth.uid(),
      'cms_patch.rollback',
      'cms_patch_revision',
      v_patch.id,
      btrim(p_reason),
      jsonb_build_object(
        'site_id', v_patch.site_id,
        'target_url', v_patch.target_url,
        'previous_snapshot_id', v_patch.previous_snapshot_id,
        'rollback_snapshot_id', v_rollback_snapshot_id
      ),
      v_rolled_back_at
    );

    return jsonb_build_object(
      'patch_id', v_patch.id,
      'status', 'rolled_back',
      'rollback_snapshot_id', v_rollback_snapshot_id,
      'restored_snapshot_id', v_patch.previous_snapshot_id,
      'rolled_back_at', v_rolled_back_at,
      'already_rolled_back', false
    );
  exception
    when others then
      raise;
  end;
end;
$$;

revoke all on function public.rollback_cms_patch(uuid, text) from public, anon;
grant execute on function public.rollback_cms_patch(uuid, text) to authenticated;
