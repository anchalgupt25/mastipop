-- Flow 10 (quotes first): the family's own pictures for decor and cake, uploaded during the chat.
-- Pros later quote on them. Files live in the private media bucket under inspiration/<booking>/.
create table inspiration_photos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id) on delete cascade,
  area text not null check (area in ('decor', 'cake')),
  source text not null default 'uploaded' check (source in ('uploaded', 'picked')),
  storage_path text not null,
  content_type text not null,
  sha256 text not null,
  removed_at timestamptz
);
create index inspiration_photos_booking_idx on inspiration_photos (booking_id);
alter table inspiration_photos enable row level security;
