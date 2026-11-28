create table account (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  -- Assigned once from a hash of the first identity key. Never updated.
  arm text not null check (arm in ('treatment', 'holdout')),
  first_outbound_at timestamptz,
  synthetic boolean not null,
  created_at timestamptz not null default now()
);

create table source (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'lead_record', 'call_transcript', 'call_recap', 'email', 'document',
    'crm_snapshot', 'human_note', 'outcome_observation')),
  account_id uuid references account (id),
  external_id text,
  -- Makes ingestion idempotent.
  content_hash text not null unique,
  -- Date of the source in the world. Reference for relative dates.
  occurred_at timestamptz not null,
  raw_path text,
  language text,
  synthetic boolean not null,
  created_at timestamptz not null default now()
);

create table account_key (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references account (id),
  kind text not null check (kind in ('place_id', 'domain', 'phone')),
  value text not null,
  source_id uuid references source (id),
  created_at timestamptz not null default now(),
  unique (kind, value)
);
create index account_key_account on account_key (account_id);

-- The scrape cache and its cost ledger.
create table lead_scrape_run (
  id uuid primary key default gen_random_uuid(),
  input_hash text not null unique,
  actor text not null,
  provider_run_id text not null,
  -- As reported by the provider, unrounded.
  cost_usd numeric not null,
  item_count integer not null,
  dataset_path text not null,
  created_at timestamptz not null default now()
);
