-- 0008 — Golden candidate provenance in the review queue (v2 WP9 follow-up, D-053)
--
-- The local JSONL store keeps the producer's source/licence/synthetic/
-- provenance/createdAt/checks on a golden-candidate row. Mirror that column in
-- Supabase so an approved export cannot invent provenance on the deployed
-- path. Human approval still happens only through the operator API.

alter table ml_review_queue
  add column if not exists golden_candidate jsonb;

comment on column ml_review_queue.golden_candidate is
  'Original propose_golden_v2.py metadata; human approval must not rewrite source, licence, synthetic or provenance.';
