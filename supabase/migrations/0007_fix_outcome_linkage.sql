-- 0007 — Fix → outcome linkage (v3 WP1)
--
-- Durable mirror of the local `outcome-changes.jsonl` chain. A model-written
-- fix is only insertable when the full chain exists: model call, human review
-- decision, approval and CMS deploy. The CHECK constraint is a second line of
-- defence behind `assertDeployedFix()` in TypeScript. Outcome provenance stays
-- in `outcomes.jsonl` and is never upgraded by this table.

create table if not exists fix_outcome_linkage (
  change_id text primary key,
  site_url text not null,
  page_url text not null,
  fix_kind text not null,
  source text not null check (source in ('rules', 'model', 'manual', 'deployment')),
  task text,
  provider text,
  adapter_version text,
  baseline_provider_model_id text,
  model_call_id text,
  review_id text,
  approval_id text,
  deploy_id text,
  rollback_id text,
  applied_at timestamptz not null,
  provenance text not null check (provenance in ('measured', 'estimated', 'unavailable')),
  constraint model_fix_requires_full_chain check (
    source <> 'model'
    or (
      model_call_id is not null and review_id is not null
      and approval_id is not null and deploy_id is not null
    )
  )
);

create index if not exists fix_outcome_linkage_kind_idx
  on fix_outcome_linkage (fix_kind, provider, adapter_version);

create index if not exists fix_outcome_linkage_deploy_idx
  on fix_outcome_linkage (deploy_id);

comment on table fix_outcome_linkage is
  'One row per applied fix. A model fix requires a review decision, an approval and a deploy id before an OutcomeRecord can exist.';
