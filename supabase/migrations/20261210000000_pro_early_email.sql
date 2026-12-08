-- Email early in pro sign-up (decisions 2026-12-08). Step 0e saves the email the pro gives, unconfirmed:
-- not unique (two drafts may share one, and saving never reveals an existing profile). It becomes
-- vendors.email when a code to it is confirmed. Founder-only: the host side never sees it.
alter table vendors add column contact_email text;
create index vendors_contact_email_idx on vendors (lower(contact_email)) where contact_email is not null;

-- Single-use links back to a pro's own draft, sent in the one onboarding reminder. Only hashes are kept.
create table vendor_links (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id uuid not null references vendors (id) on delete cascade,
  purpose text not null check (purpose in ('resume')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index vendor_links_vendor_idx on vendor_links (vendor_id);
alter table vendor_links enable row level security;
