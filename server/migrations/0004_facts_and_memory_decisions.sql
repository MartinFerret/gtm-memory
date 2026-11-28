-- An immutable statement about an account, with provenance and two time axes:
--   valid_from / valid_to       when it was true in the world
--   recorded_at / superseded_at when the system knew it
create table fact (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references account (id),
  type text not null check (type in (
    'icp_attribute', 'objection', 'buying_reason', 'decision_maker', 'budget',
    'next_step', 'status', 'approach_outcome')),
  attribute text not null,
  value jsonb not null,
  value_text text not null,
  authority text not null check (authority in (
    'model_extraction', 'third_party_data', 'human_note', 'crm_human_field', 'measured_outcome')),
  confidence real not null check (confidence between 0 and 1),
  source_id uuid not null references source (id),
  segment_id uuid references source_segment (id),
  quote text,
  quote_start integer,
  quote_end integer,
  speaker_role text,
  speaker_label text,
  valid_from timestamptz not null,
  valid_to timestamptz,
  recorded_at timestamptz not null,
  superseded_at timestamptz,
  superseded_by uuid references fact (id),
  trace_id text,
  model text,
  prompt_version text,
  -- A model's claim is only kept with the words that prove it.
  check (authority <> 'model_extraction' or (quote is not null and segment_id is not null)),
  check (valid_to is null or valid_to >= valid_from)
);
create index fact_current on fact (account_id, type, attribute) where superseded_at is null;

-- Facts are never rewritten. The only change allowed is to mark a row as superseded, once.
create function fact_is_immutable() returns trigger language plpgsql as $$
begin
  if old.superseded_at is not null then
    raise exception 'fact % is already superseded and cannot change', old.id;
  end if;
  if new.superseded_at is null
     or (to_jsonb(new) - 'superseded_at' - 'superseded_by') <> (to_jsonb(old) - 'superseded_at' - 'superseded_by') then
    raise exception 'fact % is immutable: only superseded_at and superseded_by may be set, once', old.id;
  end if;
  return new;
end $$;
create trigger fact_immutable before update on fact for each row execute function fact_is_immutable();

-- The explicit update step: one row per candidate, including those that changed nothing.
create table memory_decision (
  id uuid primary key default gen_random_uuid(),
  -- Order of decisions, stable even when several share a timestamp.
  seq bigserial not null,
  account_id uuid not null references account (id),
  source_id uuid references source (id),
  candidate jsonb not null,
  operation text not null check (operation in ('add', 'complete', 'invalidate', 'ignore')),
  compared_fact_ids uuid[] not null default '{}',
  result_fact_id uuid references fact (id),
  decided_by text not null check (decided_by in ('rule', 'model', 'human')),
  reason text not null,
  -- A lower authority contradicted a higher one, or the decision needs a human look.
  conflict boolean not null default false,
  trace_id text,
  created_at timestamptz not null
);
create index memory_decision_account on memory_decision (account_id, created_at);
