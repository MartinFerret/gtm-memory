-- Operator-defined. The unit that outcomes are counted for.
create table approach (
  id uuid primary key default gen_random_uuid(),
  segment text not null,
  angle text not null,
  channel text not null,
  -- Which accounts the segment covers, e.g. {"sectorIncludes": ["boulangerie"], "hasWebsite": false}.
  applies_to jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (segment, angle, channel)
);

-- An action waiting for, or past, the operator's decision. Nothing reaches the CRM from here
-- without status 'approved'.
create table proposal (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references account (id),
  origin text not null check (origin in ('qualify_lead', 'update_deal_after_call', 'account_advisor')),
  action_type text not null check (action_type in (
    'create_company', 'create_contact', 'create_deal', 'change_deal_stage', 'add_note', 'create_task', 'suggested_email')),
  approach_id uuid references approach (id),
  payload jsonb not null,
  -- Before and after, computed from the live CRM state when the proposal was made.
  preview jsonb not null,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in (
    'pending', 'approved', 'rejected', 'executing', 'verified', 'failed', 'expired')),
  decided_by text,
  decided_at timestamptz,
  decision_reason text,
  edited_payload jsonb,
  trace_id text,
  created_at timestamptz not null
);
create index proposal_pending on proposal (created_at) where status = 'pending';

-- Why the proposal was made.
create table proposal_citation (
  proposal_id uuid not null references proposal (id),
  fact_id uuid not null references fact (id),
  role text not null check (role in ('supports', 'evidence_for', 'evidence_against')),
  primary key (proposal_id, fact_id)
);

-- The system never proposes anything for a holdout account.
create function proposal_never_for_holdout() returns trigger language plpgsql as $$
begin
  if (select arm from account where id = new.account_id) = 'holdout' then
    raise exception 'account % is in the holdout: no proposal may be made for it', new.account_id;
  end if;
  return new;
end $$;
create trigger proposal_holdout before insert on proposal for each row execute function proposal_never_for_holdout();

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  seq bigserial not null,
  at timestamptz not null,
  actor text not null check (actor in ('human', 'system', 'advisor')),
  event text not null,
  entity_type text not null,
  entity_id uuid,
  detail jsonb not null default '{}'
);

-- The audit log is append-only.
create function audit_log_is_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'audit_log is append-only';
end $$;
create trigger audit_log_no_update before update on audit_log for each row execute function audit_log_is_append_only();
