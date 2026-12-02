-- Slice 7: the host's package (flow 03, business-rules §1.4). Every number the package screen shows
-- comes from a snapshot row written by code, never from model text.

-- Sample pros exist only in local and test seed data (supabase/seed.sql), so a demo can run before
-- real pilot pros are added. The flag lets the package say "Sample pro" and lets checks prove none
-- reach production.
alter table vendors add column sample boolean not null default false;

-- One row per version of a booking's package. A new version is saved on every change the host makes.
create table package_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id),
  version integer not null,
  lines jsonb not null,
  alternatives jsonb not null default '{}',
  left_out jsonb not null default '[]',
  total_cents integer not null check (total_cents >= 0),
  collected_by_mastipop_cents integer not null check (collected_by_mastipop_cents >= 0),
  paid_direct_cents integer not null default 0 check (paid_direct_cents >= 0),
  fee_cents integer not null default 0 check (fee_cents >= 0),
  budget_cents integer,
  budget_firm boolean,
  unique (booking_id, version)
);
create index package_snapshots_booking_idx on package_snapshots (booking_id, version desc);

alter table package_snapshots enable row level security;
