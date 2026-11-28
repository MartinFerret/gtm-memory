-- One row per attempt to carry out an approved proposal.
create table action_execution (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references proposal (id),
  attempt integer not null,
  crm_object_type text,
  crm_object_id text,
  write_status text not null check (write_status in ('written', 'error')),
  -- What we expected the CRM to hold, what we read back, and the done-gate outcome.
  verification jsonb not null,
  verified_at timestamptz,
  -- Also written in the CRM activity, to link an outcome back to this run.
  trace_id text,
  created_at timestamptz not null,
  unique (proposal_id, attempt)
);
