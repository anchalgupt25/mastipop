-- Flow 10 part 2 (quotes first): pros quote on the family's pictures before the package is built.
-- One request per booking, area and pro; one item per picture. States change only via transition().
create table quote_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  booking_id uuid not null references bookings(id) on delete cascade,
  area text not null check (area in ('decor', 'cake')),
  vendor_id uuid not null references vendors(id),
  state text not null default 'SENT' check (state in ('SENT', 'ANSWERED', 'DECLINED', 'EXPIRED', 'CANCELLED')),
  version int not null default 0,
  sent_at timestamptz not null default now(),
  reply_by timestamptz not null,
  reminded_at timestamptz,
  answered_at timestamptz,
  free_that_day boolean,
  -- a price above the pro's public prices waits for the founder's OK before the parent can see it
  needs_founder_ok boolean not null default false,
  founder_ok_at timestamptz,
  founder_ok_by text,
  unique (booking_id, area, vendor_id)
);
create index quote_requests_booking_idx on quote_requests (booking_id);
create index quote_requests_vendor_idx on quote_requests (vendor_id);
alter table quote_requests enable row level security;

create table quote_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  quote_request_id uuid not null references quote_requests(id) on delete cascade,
  inspiration_photo_id uuid not null references inspiration_photos(id),
  answer text not null check (answer in ('as_is', 'with_changes', 'not_this')),
  changes text,
  closeness text check (closeness in ('same', 'close', 'different')),
  -- per size: backdrop and full (backdrop + welcome board + small arch) for decor, cake for cake
  backdrop_cents int check (backdrop_cents > 0),
  full_cents int check (full_cents > 0),
  cake_cents int check (cake_cents > 0),
  unique (quote_request_id, inspiration_photo_id)
);
alter table quote_items enable row level security;

alter table vendor_links drop constraint if exists vendor_links_purpose_check;
alter table vendor_links add constraint vendor_links_purpose_check check (purpose in ('resume', 'quote'));
alter table vendor_links add column redirect_to text;
