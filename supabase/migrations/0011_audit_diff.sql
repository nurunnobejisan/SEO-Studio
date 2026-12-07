create or replace function public.get_audit_diff(p_run_a uuid, p_run_b uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_run_a public.audit_crawl_runs%rowtype;
  v_run_b public.audit_crawl_runs%rowtype;
  v_new_issues jsonb;
  v_resolved_issues jsonb;
  v_persisting_issues jsonb;
  v_pillar_deltas jsonb;
  v_score_delta numeric;
begin
  if auth.uid() is null then
    raise exception 'authentication required'
      using errcode = '42501';
  end if;

  select *
    into v_run_a
    from public.audit_crawl_runs
   where id = p_run_a;
  if not found then
    raise exception 'audit run not found or not authorized'
      using errcode = '42501';
  end if;

  select *
    into v_run_b
    from public.audit_crawl_runs
   where id = p_run_b;
  if not found then
    raise exception 'audit run not found or not authorized'
      using errcode = '42501';
  end if;

  if v_run_a.workspace_id <> v_run_b.workspace_id
     or v_run_a.site_id <> v_run_b.site_id then
    raise exception 'audit runs must belong to the same workspace and site'
      using errcode = '22023';
  end if;

  if not public.is_workspace_member(v_run_a.workspace_id) then
    raise exception 'workspace access denied'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'issue_key', b.issue_key,
        'category', b.category,
        'severity', b.severity,
        'issue', b.issue
      )
      order by b.severity, b.issue_key
    ),
    '[]'::jsonb
  )
    into v_new_issues
    from public.audit_issues b
   where b.workspace_id = v_run_b.workspace_id
     and b.crawl_run_id = v_run_b.id
     and b.status = 'open'
     and not exists (
       select 1
         from public.audit_issues a
        where a.workspace_id = v_run_a.workspace_id
          and a.crawl_run_id = v_run_a.id
          and a.issue_key = b.issue_key
          and a.status = 'open'
     );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'issue_key', a.issue_key,
        'category', a.category,
        'severity', a.severity,
        'issue', a.issue
      )
      order by a.severity, a.issue_key
    ),
    '[]'::jsonb
  )
    into v_resolved_issues
    from public.audit_issues a
   where a.workspace_id = v_run_a.workspace_id
     and a.crawl_run_id = v_run_a.id
     and a.status = 'open'
     and not exists (
       select 1
         from public.audit_issues b
        where b.workspace_id = v_run_b.workspace_id
          and b.crawl_run_id = v_run_b.id
          and b.issue_key = a.issue_key
          and b.status = 'open'
     );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'issue_key', a.issue_key,
        'category', b.category,
        'severity', b.severity,
        'issue_a', a.issue,
        'issue_b', b.issue
      )
      order by b.severity, a.issue_key
    ),
    '[]'::jsonb
  )
    into v_persisting_issues
    from public.audit_issues a
    join public.audit_issues b
      on b.workspace_id = v_run_b.workspace_id
     and b.crawl_run_id = v_run_b.id
     and b.issue_key = a.issue_key
     and b.status = 'open'
   where a.workspace_id = v_run_a.workspace_id
     and a.crawl_run_id = v_run_a.id
     and a.status = 'open';

  if v_run_a.score is null or v_run_b.score is null then
    v_score_delta := null;
  else
    v_score_delta := v_run_b.score - v_run_a.score;
  end if;

  select coalesce(jsonb_object_agg(pillar, delta), '{}'::jsonb)
    into v_pillar_deltas
    from (
      select
        pillars.pillar,
        coalesce(
          (case
            when jsonb_typeof(v_run_b.pillar_scores -> pillars.pillar) = 'number'
              then v_run_b.pillar_scores ->> pillars.pillar
          end)::numeric,
          0
        )
        -
        coalesce(
          (case
            when jsonb_typeof(v_run_a.pillar_scores -> pillars.pillar) = 'number'
              then v_run_a.pillar_scores ->> pillars.pillar
          end)::numeric,
          0
        ) as delta
      from (
        select key as pillar
          from jsonb_object_keys(v_run_a.pillar_scores) as a_keys(key)
        union
        select key as pillar
          from jsonb_object_keys(v_run_b.pillar_scores) as b_keys(key)
      ) as pillars
    ) as deltas;

  return jsonb_build_object(
    'run_a', v_run_a.id,
    'run_b', v_run_b.id,
    'new_issues', v_new_issues,
    'resolved_issues', v_resolved_issues,
    'persisting_issues', v_persisting_issues,
    'score_delta', v_score_delta,
    'pillar_deltas', v_pillar_deltas
  );
end;
$$;

revoke all on function public.get_audit_diff(uuid, uuid) from public, anon;
grant execute on function public.get_audit_diff(uuid, uuid) to authenticated;
