-- Slice 8: hold → founder approval → pros confirmed → book, with payments recorded by hand (flow 03, 09).

alter table bookings add column held_at timestamptz;
alter table bookings add column held_version integer;          -- the package_snapshots version the host held
alter table bookings add column promised_at timestamptz;       -- "I'll confirm your pros by …"
alter table bookings add column confirmed_at timestamptz;      -- every pro said yes
alter table bookings add column hold_until timestamptz;        -- pros hold the date until then
alter table bookings add column booked_at timestamptz;
alter table bookings add column ref text unique;               -- Zelle memo, e.g. MP-4F2A9C

-- One job per package line, made when the founder approves the held package.
alter table jobs add column vendor_id uuid references vendors(id);
alter table jobs add column vendor_package_id uuid;
alter table jobs add column name text;
alter table jobs add column host_line_cents integer;
alter table jobs add column vendor_offer_cents integer;
alter table jobs add column paid_direct boolean not null default false;
alter table jobs add column confirmed_at timestamptz;
create index jobs_booking_idx on jobs (booking_id);

-- A pro's Zelle for payouts (and, for a Class A baker only, shown to the host on Pay your baker after booking).
alter table vendors add column zelle text;

-- Host payments, recorded by the founder in the alpha (business-rules §2, §1.6).
create table payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id),
  job_id uuid references jobs(id),
  kind text not null check (kind in ('deposit', 'pre_party', 'party_day', 'direct', 'refund')),
  payee text not null check (payee in ('mastipop', 'vendor_direct')),
  amount_cents integer not null check (amount_cents >= 0),
  due_at timestamptz not null,
  method text not null default 'zelle_manual' check (method in ('zelle_manual', 'stripe')),
  status text not null default 'due' check (status in ('due', 'received', 'refunded', 'failed')),
  reference text,
  received_at timestamptz,
  recorded_by text,
  host_confirmed_at timestamptz,
  vendor_confirmed_at timestamptz,
  note text
);
create index payments_booking_idx on payments (booking_id);
alter table payments enable row level security;
