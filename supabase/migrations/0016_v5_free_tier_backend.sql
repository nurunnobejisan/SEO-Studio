-- v5.0 Free-Tier Backend: GEO Drift Events, Scheduled Jobs & pgvector Semantic Embeddings
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.geo_drift_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  domain TEXT NOT NULL,
  llms_txt_changed BOOLEAN NOT NULL DEFAULT FALSE,
  robots_ai_diff JSONB NOT NULL DEFAULT '{}'::jsonb,
  schema_diff JSONB NOT NULL DEFAULT '{}'::jsonb,
  previous_citability_score INTEGER,
  current_citability_score INTEGER,
  provenance TEXT NOT NULL CHECK (provenance IN ('measured', 'estimated', 'unavailable')),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_geo_drift_property_time
  ON public.geo_drift_events (property_id, detected_at DESC);

CREATE TABLE IF NOT EXISTS public.scheduled_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL,
  property_id UUID NOT NULL,
  cron_expression TEXT NOT NULL DEFAULT '0 6 * * 1',
  target_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  notification_targets JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.page_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  embedding vector(768),
  method TEXT NOT NULL DEFAULT 'deterministic-tfidf',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (property_id, url)
);

ALTER TABLE public.geo_drift_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_embeddings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_geo_drift"
  ON public.geo_drift_events FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "authenticated_manage_scheduled_jobs"
  ON public.scheduled_jobs FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "authenticated_manage_page_embeddings"
  ON public.page_embeddings FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
