-- /workshops: teachers who want to run paid local classes (the founder's workshops landing page).
-- Kept apart from the party waitlist so they're tracked on their own in /ops/workshops.
-- Step 1 (email, teach, city, source) is required; step 2 (stage, blocker, venue, phone) is optional
-- and fills the same row.
create table workshop_signups (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text not null,
  teach text not null,
  city text not null,
  -- ?src=, else utm_source, else the referring site, else 'direct' (src/workshops/source.ts)
  source text not null default 'direct' check (source ~ '^[a-z0-9._-]{1,60}$'),
  utm jsonb not null default '{}'::jsonb,
  stage text,
  blocker text,
  venue text,
  phone text check (phone is null or phone ~ '^\+1\d{10}$'),
  details_at timestamptz
);

-- One row per email, whatever the capitals.
create unique index workshop_signups_email_idx on workshop_signups (lower(email));
create index workshop_signups_created_idx on workshop_signups (created_at desc);

create trigger workshop_signups_updated_at before update on workshop_signups for each row execute function set_updated_at();

-- Server-only, like the waitlist: the public API roles can't read or write it.
alter table workshop_signups enable row level security;
