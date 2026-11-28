-- One row per account and window, created when the first outbound contact is known.
-- Both arms are measured the same way.
create table outcome_check (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references account (id),
  window_days integer not null check (window_days in (7, 30)),
  -- The approach whose segment the account falls in, for both arms.
  approach_id uuid references approach (id),
  -- The executed proposal that preceded the window, if any (treatment arm only).
  proposal_id uuid references proposal (id),
  due_at timestamptz not null,
  checked_at timestamptz,
  replied boolean,
  meeting_booked boolean,
  deal_advanced boolean,
  -- Debug signal only. Never reported as a result.
  opened boolean,
  simulated boolean not null default false,
  evidence_fact_id uuid references fact (id),
  created_at timestamptz not null,
  unique (account_id, window_days)
);
create index outcome_check_due on outcome_check (due_at) where checked_at is null;

-- Counts per approach, arm and window. Counts only: whether they mean anything is decided
-- by the reader of this view against a minimum sample, never by a rate computed here.
create view approach_scoreboard as
select
  o.approach_id,
  a.arm,
  o.window_days,
  count(*)::int as accounts,
  count(*) filter (where o.replied)::int as replied,
  count(*) filter (where o.meeting_booked)::int as meetings,
  count(*) filter (where o.deal_advanced)::int as deals_advanced,
  count(*) filter (where o.simulated)::int as simulated
from outcome_check o
join account a on a.id = o.account_id
where o.checked_at is not null and o.approach_id is not null
group by o.approach_id, a.arm, o.window_days;
