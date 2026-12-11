-- Slice 10: invites and guest RSVP (flow 04). The host shares the invite link from their own phone;
-- MastiPop never messages guests (decisions 2026-12-10). Guests reach the invite only by its
-- unguessable slug, through the server: RLS on, no policies, like the other server-only tables.

create table invites (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  booking_id uuid not null unique references bookings(id),
  slug text not null unique,
  headline text not null,
  message text not null,
  from_line text not null,
  colour text not null default 'pink' check (colour in ('pink', 'marigold', 'mint', 'sky')),
  theme_snapshot text,
  start_time text not null,
  end_time text,
  rsvp_by date not null,
  design_approved_at timestamptz,
  created_before_booking boolean not null default false,
  version integer not null default 0
);

create table rsvps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  invite_id uuid not null references invites(id) on delete cascade,
  guest_name text not null,
  response text not null check (response in ('yes', 'maybe', 'no')),
  adults integer not null default 0 check (adults between 0 and 20),
  kids integer not null default 0 check (kids between 0 and 20),
  allergies text,
  note text,
  source text not null default 'link' check (source in ('link', 'host_entered')),
  -- The guest's browser keeps the token so they can change their reply; only the hash is stored.
  edit_token_hash text unique,
  removed_at timestamptz
);

create index rsvps_invite_idx on rsvps (invite_id) where removed_at is null;

alter table invites enable row level security;
alter table rsvps enable row level security;
