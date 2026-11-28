-- A database belongs to one environment (demo or real) for good.
-- The single row is written by the app on its first start.
create table environment_marker (
  singleton boolean primary key default true check (singleton),
  environment text not null check (environment in ('demo', 'real')),
  claimed_at timestamptz not null default now()
);
