-- Crawl ingestion, trend rollups, and bounded payload retention (PLpgSQL).
-- Adapted to the actual schema: crawl_runs + crawl_pages (no workspaces/audit_issues tables).

create or replace function public.ingest_crawl_batch(
  p_crawl_run_id uuid,
  p_pages jsonb,
  p_issues jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_run public.crawl_runs%rowtype;
  v_page jsonb;
  v_issue jsonb;
  v_inserted_snapshots integer := 0;
  v_upserted_issues integer := 0;
  v_pages_crawled integer := 0;
  v_pages_discovered integer := 0;
  v_issue_counts jsonb := '{}'::jsonb;
  v_overall_score numeric := 100;
  v_pillar_scores jsonb := '{}'::jsonb;
  v_now timestamptz := now();
  v_url text;
  v_severity text;
  v_key text;
  v_count integer;
begin
  if p_crawl_run_id is null then
    raise exception using errcode = '22004', message = 'p_crawl_run_id is required';
  end if;
  if p_pages is null or jsonb_typeof(p_pages) <> 'array' then
    raise exception using errcode = '22023', message = 'p_pages must be a JSON array';
  end if;
  if p_issues is null then
    p_issues := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_issues) <> 'array' then
    raise exception using errcode = '22023', message = 'p_issues must be a JSON array';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_crawl_run_id::text, 0));

  select * into v_run
  from public.crawl_runs
  where id = p_crawl_run_id
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'crawl run not found or not accessible';
  end if;

  if v_run.status not in ('pending', 'running') then
    raise exception using errcode = '55000', message = format('crawl run %s is not ingestible (status=%s)', p_crawl_run_id, v_run.status);
  end if;

  for v_page in select value from jsonb_array_elements(p_pages) as value
  loop
    v_url := coalesce(v_page->>'url', v_page->>'final_url', v_page->>'finalUrl');
    if v_url is null or btrim(v_url) = '' then
      raise exception using errcode = '22023', message = 'each page must include a non-empty url';
    end if;

    insert into public.crawl_pages (
      crawl_run_id,
      url,
      final_url,
      status_code,
      redirect_chain,
      canonical,
      robots_meta,
      title,
      meta_description,
      h1_h6,
      word_count,
      content_hash,
      images,
      internal_links,
      external_links,
      hreflang,
      json_ld,
      open_graph,
      response_time_ms,
      depth,
      in_sitemap,
      needs_js_rendering,
      issues,
      crawled_at
    ) values (
      p_crawl_run_id,
      v_url,
      coalesce(v_page->>'final_url', v_page->>'finalUrl', v_url),
      coalesce((v_page->>'status_code')::integer, (v_page->>'statusCode')::integer, 0),
      coalesce(v_page->'redirect_chain', v_page->'redirectChain', '[]'::jsonb),
      v_page->>'canonical',
      coalesce(v_page->>'robots_meta', v_page->>'robotsMeta'),
      v_page->>'title',
      coalesce(v_page->>'meta_description', v_page->>'metaDescription'),
      coalesce(v_page->'h1_h6', v_page->'h1H6', '[]'::jsonb),
      coalesce((v_page->>'word_count')::integer, (v_page->>'wordCount')::integer, 0),
      coalesce(v_page->>'content_hash', v_page->>'contentHash', ''),
      coalesce(v_page->'images', '[]'::jsonb),
      coalesce(v_page->'internal_links', v_page->'internalLinks', '[]'::jsonb),
      coalesce(v_page->'external_links', v_page->'externalLinks', '[]'::jsonb),
      coalesce(v_page->'hreflang', '[]'::jsonb),
      coalesce(v_page->'json_ld', v_page->'jsonLd', '[]'::jsonb),
      coalesce(v_page->'open_graph', v_page->'openGraph', '{}'::jsonb),
      coalesce((v_page->>'response_time_ms')::integer, (v_page->>'responseTimeMs')::integer, 0),
      coalesce((v_page->>'depth')::integer, 0),
      coalesce((v_page->>'in_sitemap')::boolean, (v_page->>'inSitemap')::boolean, false),
      coalesce((v_page->>'needs_js_rendering')::boolean, (v_page->>'needsJsRendering')::boolean, false),
      coalesce(v_page->'issues', '[]'::jsonb),
      coalesce((v_page->>'crawled_at')::timestamptz, (v_page->>'crawledAt')::timestamptz, v_now)
    )
    on conflict (crawl_run_id, url) do update set
      final_url = excluded.final_url,
      status_code = excluded.status_code,
      redirect_chain = excluded.redirect_chain,
      canonical = excluded.canonical,
      robots_meta = excluded.robots_meta,
      title = excluded.title,
      meta_description = excluded.meta_description,
      h1_h6 = excluded.h1_h6,
      word_count = excluded.word_count,
      content_hash = excluded.content_hash,
      images = excluded.images,
      internal_links = excluded.internal_links,
      external_links = excluded.external_links,
      hreflang = excluded.hreflang,
      json_ld = excluded.json_ld,
      open_graph = excluded.open_graph,
      response_time_ms = excluded.response_time_ms,
      depth = excluded.depth,
      in_sitemap = excluded.in_sitemap,
      needs_js_rendering = excluded.needs_js_rendering,
      issues = excluded.issues,
      crawled_at = excluded.crawled_at;

    v_inserted_snapshots := v_inserted_snapshots + 1;

    -- count embedded issues for rollup
    if jsonb_typeof(coalesce(v_page->'issues', '[]'::jsonb)) = 'array' then
      for v_issue in select value from jsonb_array_elements(coalesce(v_page->'issues', '[]'::jsonb)) as value
      loop
        v_upserted_issues := v_upserted_issues + 1;
        v_severity := lower(coalesce(v_issue->>'severity', 'info'));
        if v_severity not in ('critical', 'warning', 'info') then
          v_severity := 'info';
        end if;
        v_key := v_severity;
        v_count := coalesce((v_issue_counts->>v_key)::integer, 0) + 1;
        v_issue_counts := jsonb_set(v_issue_counts, array[v_key], to_jsonb(v_count), true);
      end loop;
    end if;
  end loop;

  -- count explicit issues array (signature compat / batch issue reporting)
  for v_issue in select value from jsonb_array_elements(p_issues) as value
  loop
    v_upserted_issues := v_upserted_issues + 1;
    v_severity := lower(coalesce(v_issue->>'severity', 'info'));
    if v_severity not in ('critical', 'warning', 'info') then
      v_severity := 'info';
    end if;
    v_key := v_severity;
    v_count := coalesce((v_issue_counts->>v_key)::integer, 0) + 1;
    v_issue_counts := jsonb_set(v_issue_counts, array[v_key], to_jsonb(v_count), true);
  end loop;

  select count(*)::integer into v_pages_crawled
  from public.crawl_pages
  where crawl_run_id = p_crawl_run_id;

  v_pages_discovered := greatest(coalesce(v_run.pages_discovered, 0), v_pages_crawled);

  -- simple deterministic score: start at 100, penalize by severity
  v_overall_score := greatest(
    0,
    100
      - (coalesce((v_issue_counts->>'critical')::integer, 0) * 5)
      - (coalesce((v_issue_counts->>'warning')::integer, 0) * 2)
      - (coalesce((v_issue_counts->>'info')::integer, 0) * 1)
  );

  v_pillar_scores := jsonb_build_object(
    'crawl', v_overall_score,
    'content', greatest(0, 100 - (coalesce((v_issue_counts->>'warning')::integer, 0) * 2)),
    'technical', greatest(0, 100 - (coalesce((v_issue_counts->>'critical')::integer, 0) * 5))
  );

  update public.crawl_runs
  set
    pages_crawled = v_pages_crawled,
    pages_discovered = v_pages_discovered,
    status = 'running',
    site_summary = coalesce(site_summary, '{}'::jsonb) || jsonb_build_object(
      'last_ingest_at', v_now,
      'issueCounts', jsonb_build_object(
        'critical', coalesce((v_issue_counts->>'critical')::integer, 0),
        'warning', coalesce((v_issue_counts->>'warning')::integer, 0),
        'info', coalesce((v_issue_counts->>'info')::integer, 0),
        'total', v_upserted_issues
      ),
      'overallScore', v_overall_score,
      'pillarScores', v_pillar_scores
    )
  where id = p_crawl_run_id;

  return jsonb_build_object(
    'crawl_run_id', p_crawl_run_id,
    'inserted_snapshots', v_inserted_snapshots,
    'upserted_issues', v_upserted_issues,
    'overall_score', v_overall_score,
    'pillar_scores', v_pillar_scores,
    'pages_crawled', v_pages_crawled
  );
end;
$$;

create or replace function public.get_workspace_seo_trends(
  p_property_id uuid,
  p_bucket text default 'day',
  p_days integer default 30
)
returns table (
  bucket_start timestamptz,
  crawl_runs integer,
  pages_crawled integer,
  avg_overall_score numeric,
  critical_issues integer,
  warning_issues integer,
  info_issues integer,
  top_issue_codes jsonb
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_bucket text := lower(coalesce(p_bucket, 'day'));
  v_days integer := greatest(coalesce(p_days, 30), 1);
  v_since timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 30), 1));
begin
  if p_property_id is null then
    raise exception using errcode = '22004', message = 'p_property_id is required';
  end if;
  if v_bucket not in ('day', 'week') then
    raise exception using errcode = '22023', message = 'p_bucket must be day or week';
  end if;
  if p_days < 1 or p_days > 365 then
    raise exception using errcode = '22023', message = 'p_days must be between 1 and 365';
  end if;

  -- Ensure caller can see at least the property context via RLS-visible crawl_runs.
  -- (RLS on crawl_runs/properties enforces access; if no rows are visible, result is empty.)

  return query
  with runs_in_window as (
    select
      r.id,
      date_trunc(v_bucket, r.started_at) as bucket_start,
      coalesce(r.pages_crawled, 0) as pages_crawled,
      coalesce((r.site_summary->>'overallScore')::numeric, 100) as overall_score,
      coalesce((r.site_summary->'issueCounts'->>'critical')::integer, 0) as critical_issues,
      coalesce((r.site_summary->'issueCounts'->>'warning')::integer, 0) as warning_issues,
      coalesce((r.site_summary->'issueCounts'->>'info')::integer, 0) as info_issues
    from public.crawl_runs r
    where r.property_id = p_property_id
      and r.started_at >= v_since
  ),
  issue_codes as (
    select
      date_trunc(v_bucket, r.started_at) as bucket_start,
      coalesce(issue->>'code', issue->>'id', issue->>'name', 'unknown') as issue_code,
      count(*)::integer as occurrences
    from public.crawl_runs r
    join public.crawl_pages p on p.crawl_run_id = r.id
    cross join lateral jsonb_array_elements(coalesce(p.issues, '[]'::jsonb)) as issue
    where r.property_id = p_property_id
      and r.started_at >= v_since
      and jsonb_typeof(coalesce(p.issues, '[]'::jsonb)) = 'array'
    group by 1, 2
  ),
  top_codes as (
    select
      ic.bucket_start,
      jsonb_agg(
        jsonb_build_object('code', ic.issue_code, 'occurrences', ic.occurrences)
        order by ic.occurrences desc, ic.issue_code asc
      ) filter (where ic.rn <= 10) as top_issue_codes
    from (
      select
        issue_code_rows.bucket_start,
        issue_code_rows.issue_code,
        issue_code_rows.occurrences,
        row_number() over (partition by issue_code_rows.bucket_start order by issue_code_rows.occurrences desc, issue_code_rows.issue_code asc) as rn
      from issue_codes as issue_code_rows
    ) as ic
    group by ic.bucket_start
  )
  select
    r.bucket_start,
    count(*)::integer as crawl_runs,
    sum(r.pages_crawled)::integer as pages_crawled,
    round(avg(r.overall_score)::numeric, 2) as avg_overall_score,
    sum(r.critical_issues)::integer as critical_issues,
    sum(r.warning_issues)::integer as warning_issues,
    sum(r.info_issues)::integer as info_issues,
    coalesce(tc.top_issue_codes, '[]'::jsonb) as top_issue_codes
  from runs_in_window r
  left join top_codes tc on tc.bucket_start = r.bucket_start
  group by r.bucket_start, tc.top_issue_codes
  order by r.bucket_start asc;
end;
$$;

create or replace function public.prune_old_snapshot_payloads(
  p_retention_days integer default 30,
  p_batch_size integer default 500
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_retention_days integer := coalesce(p_retention_days, 30);
  v_batch_size integer := coalesce(p_batch_size, 500);
  v_cutoff timestamptz;
  v_pruned_rows integer := 0;
  v_bytes_before bigint := 0;
  v_bytes_after bigint := 0;
begin
  if v_retention_days < 7 then
    raise exception using errcode = '22023', message = 'p_retention_days must be at least 7';
  end if;
  if v_batch_size < 1 or v_batch_size > 5000 then
    raise exception using errcode = '22023', message = 'p_batch_size must be between 1 and 5000';
  end if;

  v_cutoff := now() - make_interval(days => v_retention_days);

  -- Serialize retention runs to avoid concurrent chunk races.
  perform pg_advisory_xact_lock(hashtextextended('prune_old_snapshot_payloads', 0));

  with candidates as (
    select c.ctid, c.id
    from public.crawl_pages c
    where c.crawled_at < v_cutoff
      and (
        jsonb_array_length(coalesce(c.images, '[]'::jsonb)) > 0
        or jsonb_array_length(coalesce(c.internal_links, '[]'::jsonb)) > 0
        or jsonb_array_length(coalesce(c.external_links, '[]'::jsonb)) > 0
        or jsonb_array_length(coalesce(c.hreflang, '[]'::jsonb)) > 0
        or jsonb_array_length(coalesce(c.json_ld, '[]'::jsonb)) > 0
        or jsonb_array_length(coalesce(c.redirect_chain, '[]'::jsonb)) > 0
        or c.open_graph <> '{}'::jsonb
      )
    order by c.crawled_at asc
    limit v_batch_size
    for update
  ),
  measured as (
    select
      c.id,
      octet_length(coalesce(c.images::text, '[]'))::bigint
        + octet_length(coalesce(c.internal_links::text, '[]'))::bigint
        + octet_length(coalesce(c.external_links::text, '[]'))::bigint
        + octet_length(coalesce(c.hreflang::text, '[]'))::bigint
        + octet_length(coalesce(c.json_ld::text, '[]'))::bigint
        + octet_length(coalesce(c.redirect_chain::text, '[]'))::bigint
        + octet_length(coalesce(c.open_graph::text, '{}'))::bigint as bytes_before
    from public.crawl_pages c
    join candidates x on x.id = c.id
  ),
  updated as (
    update public.crawl_pages c
    set
      images = '[]'::jsonb,
      internal_links = '[]'::jsonb,
      external_links = '[]'::jsonb,
      hreflang = '[]'::jsonb,
      json_ld = '[]'::jsonb,
      redirect_chain = '[]'::jsonb,
      open_graph = '{}'::jsonb
    from candidates x
    where c.ctid = x.ctid
    returning c.id
  )
  select
    coalesce(count(*)::integer, 0),
    coalesce(sum(m.bytes_before), 0)::bigint
  into v_pruned_rows, v_bytes_before
  from updated u
  join measured m on m.id = u.id;

  -- After pruning the selected rows, the compacted payload size is the empty-json baseline.
  v_bytes_after := v_pruned_rows * (
    octet_length('[]') * 6 + octet_length('{}')
  );

  return jsonb_build_object(
    'pruned_rows', v_pruned_rows,
    'bytes_reclaimed_estimate', greatest(v_bytes_before - v_bytes_after, 0),
    'retention_days', v_retention_days,
    'batch_size', v_batch_size,
    'cutoff', v_cutoff
  );
end;
$$;
