-- Durable storage verification (item #1/#4)
-- 0002_task_runs.sql and 0003_site_crawl.sql already contain every column read
-- and written by src/core/crawler/storage.ts and src/core/runs.ts; this
-- migration adds only indexes used by the run-listing API. It is additive and
-- safe to run on an existing free Supabase project.

create index if not exists crawl_runs_task_run_idx
  on public.crawl_runs(task_run_id);

create index if not exists crawl_pages_crawled_at_idx
  on public.crawl_pages(crawl_run_id, crawled_at);

create index if not exists task_runs_updated_at_idx
  on public.task_runs(updated_at desc);
