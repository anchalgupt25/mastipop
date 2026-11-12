-- Slice 6: host intake with Mia (flow 02), host sign-in by email code and invite link (flow 06),
-- server-side funnel events (flow 09 § Host funnel), venues found by search, ops flags.

-- ---------- hosts ----------
alter table hosts
  add column email_verified_at timestamptz,
  add column phone text,
  add column zip text,
  add column source text;
create unique index hosts_email_idx on hosts (lower(email)) where email is not null;

-- ---------- bookings: the brief ----------
-- Queryable fields as columns; the full brief (flow 02 fields, schema-checked in code) as jsonb.
alter table bookings
  add column zip text,
  add column occasion text check (occasion in ('birthday', 'baby_shower', 'other')),
  add column time_of_day text check (time_of_day in ('morning', 'afternoon', 'evening')),
  add column kids int check (kids >= 0),
  add column adults int check (adults >= 0),
  add column budget_cents int check (budget_cents > 0),
  add column theme text,
  add column brief jsonb not null default '{}'::jsonb,
  add column intake_completed_at timestamptz;

-- ---------- intake sessions (one per intake; same-device resume) ----------
create table intake_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id),
  host_id uuid references hosts(id),
  source text not null default 'direct',
  utm jsonb not null default '{}'::jsonb,
  device text check (device in ('phone', 'desktop')),
  early_save_done boolean not null default false,
  last_active_at timestamptz not null default now()
);
create index intake_sessions_booking_idx on intake_sessions (booking_id);

-- ---------- funnel events (append-only) ----------
create table funnel_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  at timestamptz not null default clock_timestamp(),
  session_id uuid not null,
  booking_id uuid,
  host_id uuid,
  event text not null,
  step text,
  screen text,
  props jsonb not null default '{}'::jsonb,
  source text not null check (source in ('server', 'client')),
  device text
);
create index funnel_events_session_idx on funnel_events (session_id, at);
create index funnel_events_event_idx on funnel_events (event, at);

-- ---------- host sign-in ----------
create table email_codes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null,
  code_hash text not null,
  ip text,
  expires_at timestamptz not null,
  attempts int not null default 0,
  locked_until timestamptz,
  consumed_at timestamptz,
  invalidated_at timestamptz
);
create index email_codes_email_idx on email_codes (lower(email), created_at desc);
create index email_codes_ip_idx on email_codes (ip, created_at desc);

create table host_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  host_id uuid not null references hosts(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table magic_links (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  purpose text not null check (purpose in ('invite', 'resume')),
  token_hash text not null unique,
  email text not null,
  host_id uuid references hosts(id),
  intake_session_id uuid references intake_sessions(id),
  prefill jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  used_at timestamptz
);

-- ---------- venues found by search, for the founder to review ----------
create table venues (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  type text,
  area text,
  zip text,
  indoor_outdoor text,
  phone text,
  booking_link text,
  notes text,
  source text not null default 'web' check (source in ('curated', 'web')),
  source_url text,
  found_at timestamptz
);
create unique index venues_source_url_idx on venues (source_url) where source_url is not null;

-- ---------- ops flags ----------
create table ops_flags (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null,
  entity text,
  entity_id uuid,
  note text,
  status text not null default 'open' check (status in ('open', 'done'))
);

do $$
declare t text;
begin
  foreach t in array array['intake_sessions', 'venues', 'ops_flags'] loop
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
  execute 'create trigger funnel_events_append_only before update on funnel_events for each row execute function forbid_change()';
  foreach t in array array['intake_sessions', 'funnel_events', 'email_codes', 'host_sessions', 'magic_links', 'venues', 'ops_flags'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- A single model call costs fractions of a cent; keep them.
alter table model_calls alter column cost_cents type double precision;
