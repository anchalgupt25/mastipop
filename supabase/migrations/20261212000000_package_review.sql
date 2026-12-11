-- Founder reviews each package before the parent sees it (flow 09, decisions 2026-12-10).
-- Pros get a level and tags per category; every founder pick is logged so Mia can learn from it.

-- Per category (one vendor_services row per category a pro serves).
alter table vendor_services add column level text check (level in ('premium', 'standard', 'budget', 'trial'));
-- "type:word", e.g. style:pastel, price:mid, best_for:baby shower, note:on time. Founder only.
alter table vendor_services add column tags text[] not null default '{}';

-- The review step: when it started, when the parent was promised their package, who approved it.
alter table bookings add column review_started_at timestamptz;
alter table bookings add column review_due_at timestamptz;
alter table bookings add column package_approved_at timestamptz;
alter table bookings add column package_approved_by text;

-- Every founder decision on a package: approve as is, assign, replace or remove a pro.
-- `context` keeps what the founder saw (the brief, Mia's pick, the other choices) for learning.
create table package_decisions (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor text not null,
  booking_id uuid not null references bookings (id),
  snapshot_version integer,
  area text,
  action text not null check (action in ('approve', 'assign', 'replace', 'remove')),
  from_vendor_id uuid references vendors (id),
  from_package_id uuid,
  to_vendor_id uuid references vendors (id),
  to_package_id uuid,
  reasons text[] not null default '{}',
  note text,
  context jsonb not null default '{}'::jsonb
);
create index package_decisions_booking_idx on package_decisions (booking_id, at);

-- Server-only: the public API roles can't read or write it.
alter table package_decisions enable row level security;
