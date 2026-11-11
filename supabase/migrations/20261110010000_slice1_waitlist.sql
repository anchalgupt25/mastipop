-- Slice 1: mastipop.com waitlist (docs/flows/01-waitlist-site.md).
create table waitlist (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null check (kind in ('host', 'vendor')),
  name text not null,
  email text not null,
  phone text,
  city text,
  city_other text,
  party_month text check (party_month is null or party_month ~ '^\d{4}-\d{2}$'),
  business_name text,
  vendor_categories text[],
  link text,
  source text not null default 'direct' check (source in ('qr', 'social', 'direct')),
  utm jsonb not null default '{}'::jsonb,
  consent_marketing boolean not null default false,
  check (kind <> 'vendor' or phone is not null)
);

-- One row per email per list, whatever the capitals.
create unique index waitlist_kind_email_idx on waitlist (kind, lower(email));

create trigger waitlist_updated_at before update on waitlist for each row execute function set_updated_at();

-- Server-only: the public API roles can't read or write it.
alter table waitlist enable row level security;
