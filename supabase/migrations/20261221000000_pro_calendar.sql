-- Pro calendar (flow 10, founder 2026-12-14): pros mark busy days (or parts of a day), may connect Google
-- Calendar so MastiPop reads only their busy times, and may subscribe to a private feed of their jobs.

-- Busy days. One row per pro, day and source; parts are the parts of the day they're busy
-- (morning, afternoon, evening). No row means open. Google rows are replaced on each sync.
create table vendor_calendar (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors (id),
  day date not null,
  source text not null check (source in ('app', 'google', 'founder')),
  parts text[] not null check (parts <@ array['morning', 'afternoon', 'evening']::text[] and cardinality(parts) > 0),
  unique (vendor_id, day, source)
);
create index vendor_calendar_day_idx on vendor_calendar (day);
alter table vendor_calendar enable row level security;

-- A connected Google Calendar. Only the refresh token, encrypted (AES-256-GCM, key in
-- CALENDAR_TOKEN_KEY, never in git). Scope: calendar.freebusy (busy times only, never event details).
create table vendor_calendar_links (
  vendor_id uuid primary key references vendors (id),
  provider text not null default 'google' check (provider in ('google')),
  refresh_token_enc text not null,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_error text
);
alter table vendor_calendar_links enable row level security;

-- The private "add my MastiPop jobs to my calendar" link: only its hash is stored.
alter table vendors add column calendar_feed_hash text unique;
