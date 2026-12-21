-- Flow 04 (decisions 2026-12-15): the host adds guests' names and numbers and sends each a personal
-- invite link from their own WhatsApp (or text). MastiPop never messages a guest who hasn't agreed to
-- hear from it; the number is used only to open the host's own WhatsApp with the message ready.
-- The personal code ties opens and the RSVP to that guest, so the host sees who hasn't answered.
create table invite_guests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  invite_id uuid not null references invites(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- Digits only, with country code (E.164 without the plus), e.g. 14085551234.
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  -- In the personal link (/p/{slug}?g={code}); 96 random bits, URL-safe.
  code text not null unique check (code ~ '^[A-Za-z0-9_-]{16}$'),
  sent_at timestamptz,
  sent_via text check (sent_via in ('whatsapp', 'text')),
  opened_at timestamptz,
  rsvp_id uuid references rsvps(id) on delete set null,
  removed_at timestamptz
);

create unique index invite_guests_phone_idx on invite_guests (invite_id, phone) where removed_at is null;
create index invite_guests_invite_idx on invite_guests (invite_id) where removed_at is null;

-- Server only: no browser policy (hard rule 5: guests' numbers are the host's, never shown elsewhere).
alter table invite_guests enable row level security;
