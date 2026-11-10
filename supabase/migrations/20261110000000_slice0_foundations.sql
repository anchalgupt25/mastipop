-- Slice 0: the tables transition(), timers, fake senders and callModel need.
-- Later slices add columns from docs/data-model.md. Money is integer cents; times are timestamptz (UTC).

create extension if not exists pgcrypto;

-- updated_at on every write
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- append-only logs: rows are added, never changed or deleted
create or replace function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'P0001';
end $$;

-- ---------- people ----------
create table hosts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text,
  email text
);

create table vendors (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_name text,
  onboarding_state text not null default 'STARTED',
  version int not null default 0
);

-- ---------- party ----------
create table bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  host_id uuid references hosts(id),
  party_date date,
  venue_status text not null default 'pending' check (venue_status in ('booked', 'tentative', 'pending')),
  state text not null default 'INTAKE',
  version int not null default 0
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id),
  category text not null,
  state text not null default 'OPEN',
  version int not null default 0
);

create table vendor_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  job_id uuid not null references jobs(id),
  vendor_id uuid not null references vendors(id),
  state text not null default 'ASKED',
  version int not null default 0
);

create table photo_checks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  job_id uuid not null references jobs(id),
  vendor_id uuid not null references vendors(id),
  state text not null default 'AWAITING_VENDOR',
  version int not null default 0
);

-- ---------- logs and plumbing ----------
create table transitions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  at timestamptz not null default clock_timestamp(),
  entity text not null,
  entity_id uuid not null,
  from_state text not null,
  to_state text not null,
  actor text not null check (actor in ('system', 'host', 'vendor', 'founder', 'mia', 'guest')),
  reason text,
  forced boolean not null default false,
  payload jsonb
);
create index transitions_entity_idx on transitions (entity, entity_id, at);

create table scheduled_jobs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null,
  entity text,
  entity_id uuid,
  run_at timestamptz not null,
  payload jsonb,
  state text not null default 'pending' check (state in ('pending', 'running', 'done', 'cancelled', 'failed')),
  attempts int not null default 0,
  max_attempts int not null default 5,
  last_error text,
  locked_at timestamptz,
  done_at timestamptz
);
create index scheduled_jobs_due_idx on scheduled_jobs (run_at) where state = 'pending';

create table messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  thread text not null,
  direction text not null check (direction in ('in', 'out')),
  channel text not null check (channel in ('web', 'whatsapp', 'sms', 'email')),
  template text,
  to_address text,
  subject text,
  body text not null,
  mode text not null check (mode in ('log', 'live'))
);

create table model_calls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  role text not null,
  task text not null,
  model text not null,
  input_hash text not null,
  latency_ms int,
  tokens_in int,
  tokens_out int,
  cost_cents int,
  passed_validation boolean,
  error text
);

create table model_config (
  role_task text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  provider text not null,
  model_id text not null,
  effort text,
  fallback text,
  rollout_pct int not null default 100 check (rollout_pct between 0 and 100)
);

-- triggers
do $$
declare t text;
begin
  foreach t in array array['hosts', 'vendors', 'bookings', 'jobs', 'vendor_requests', 'photo_checks', 'scheduled_jobs', 'model_config'] loop
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
  foreach t in array array['transitions', 'messages', 'model_calls'] loop
    execute format('create trigger %I_append_only before update or delete on %I for each row execute function forbid_change()', t, t);
  end loop;
end $$;

-- Row-level security on every table. No policies yet: the public (anon) and
-- signed-in roles see nothing. The server connects as the database owner.
-- Each slice adds the narrow policies it needs.
do $$
declare t text;
begin
  foreach t in array array['hosts', 'vendors', 'bookings', 'jobs', 'vendor_requests', 'photo_checks', 'transitions', 'scheduled_jobs', 'messages', 'model_calls', 'model_config'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
