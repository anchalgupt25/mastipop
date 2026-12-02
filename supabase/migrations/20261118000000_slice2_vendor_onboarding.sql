-- Slice 2: vendor sign-in (flow 06 § Vendors) and chat onboarding, "I'll just tell you" path (flow 05).
-- The rate card (vendor_services + vendor_packages) has the same shape as the pilot rate-card sheet,
-- so slice 7a's ops price table reads and writes these rows too.

-- ---------- vendors: the profile ----------
alter table vendors
  add column legal_name text,
  add column business_name text,
  add column contact_name text,
  add column phone text,
  add column phone_verified_at timestamptz,
  add column email text,
  add column email_verified_at timestamptz,
  add column city text,
  add column home_zip text,
  add column bio text,
  add column story text,
  add column experience text,
  add column motivations text[] not null default '{}',
  add column events_done text[],
  add column categories text[] not null default '{}',
  -- {cities: text[]} or {miles: int}, or both
  add column service_area jsonb,
  -- {free_cities: text[]?, free_miles: int?, fee_outside_cents: int?, note: text?}
  add column travel_fee_rule jsonb,
  -- {sat: bool, sun: bool}
  add column weekends jsonb,
  add column age_confirmed_at timestamptz,
  add column whatsapp_opt_in_at timestamptz,
  add column whatsapp_opt_in boolean,
  add column terms_accepted_at timestamptz,
  add column terms_version text,
  add column baker_permit text check (baker_permit in ('cfo_class_a', 'cfo_class_b', 'retail_permit', 'none')),
  -- answers to the category-specific asks (flow 05): cosmetic_grade, borax_free, return_gift {…}
  add column category_answers jsonb not null default '{}'::jsonb,
  -- which source the vendor chose at step 2 (link, rate card, photos, chat)
  add column source_choice text,
  -- small markers for steps that have no field of their own (profile_ok, prices_done, area_done…)
  add column onboarding_flags jsonb not null default '{}'::jsonb,
  add column waitlisted_at timestamptz,
  add column submitted_at timestamptz,
  add column id_checked_at timestamptz,
  add column id_checked_by text,
  add column notes text,
  add column last_active_at timestamptz not null default now();
create unique index vendors_phone_idx on vendors (phone) where phone is not null;
create unique index vendors_email_idx on vendors (lower(email)) where email is not null;

-- ---------- where the vendor's work can be seen ----------
create table vendor_sources (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  kind text not null check (kind in ('instagram', 'facebook', 'website', 'ratecard', 'photos', 'chat')),
  url_or_file text,
  read_at timestamptz,
  extracted_json jsonb,
  -- The founder opened the page and confirmed it's theirs (first review check, before ID).
  owner_checked_at timestamptz,
  owner_checked_by text,
  -- queued: saved, to be read in slice 3
  status text not null default 'queued' check (status in ('queued', 'read', 'failed', 'not_needed'))
);
create index vendor_sources_vendor_idx on vendor_sources (vendor_id);

-- ---------- the rate card ----------
create table vendor_services (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  category text not null check (category in ('decor', 'activity', 'photography', 'cake', 'return_gift', 'rental')),
  subtype text,
  includes jsonb,
  ages jsonb,
  max_kids int check (max_kids > 0),
  duration_min int check (duration_min > 0),
  lead_time_days int check (lead_time_days >= 0),
  themeable boolean,
  open_to_custom jsonb,
  return_gift jsonb,
  specialties text[],
  want_to_try text[],
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'new_needs_trial'))
);
create index vendor_services_vendor_idx on vendor_services (vendor_id);
create unique index vendor_services_vendor_kind_idx on vendor_services (vendor_id, category, coalesce(subtype, ''));

create table vendor_packages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  service_id uuid not null references vendor_services(id) on delete cascade,
  name text not null,
  tier text check (tier in ('simple', 'standard', 'premium', 'grand')),
  includes text,
  price_rule text not null check (price_rule in ('flat', 'tiered', 'per_head', 'hourly')),
  base_cents int check (base_cents > 0),
  cap_kids int check (cap_kids > 0),
  extra_per_kid_cents int check (extra_per_kid_cents >= 0),
  rate_cents int check (rate_cents > 0),
  min_hours numeric(4, 2) check (min_hours > 0),
  -- the price anyone pays this vendor directly; a MastiPop quote may never be above it
  public_price_cents int check (public_price_cents > 0),
  extras text,
  themeable boolean,
  lead_time_days int check (lead_time_days >= 0),
  look_defining boolean not null default false,
  source text not null default 'chat' check (source in ('chat', 'ratecard', 'import', 'ops')),
  -- draft until the vendor taps Confirm on it
  confirmed_at timestamptz,
  constraint vendor_packages_rule_fields check (
    (price_rule = 'flat' and base_cents is not null)
    or (price_rule = 'tiered' and base_cents is not null and cap_kids is not null and extra_per_kid_cents is not null)
    or (price_rule = 'per_head' and rate_cents is not null)
    or (price_rule = 'hourly' and rate_cents is not null and min_hours is not null)
  )
);
create index vendor_packages_service_idx on vendor_packages (service_id);

-- ---------- photos of their own work ----------
create table portfolio_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  service_id uuid references vendor_services(id) on delete set null,
  storage_path text not null,
  content_type text not null,
  sha256 text not null,
  source text not null default 'upload' check (source in ('upload', 'import', 'live_capture')),
  tags jsonb,
  quality_score int check (quality_score between 1 and 5),
  reverse_search jsonb,
  faces_blurred boolean not null default false,
  -- the vendor ticked "my own work, OK to show parents"
  confirmed_own_work_at timestamptz,
  removed_at timestamptz
);
create index portfolio_items_vendor_idx on portfolio_items (vendor_id);

create table vendor_documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  kind text not null check (kind in ('cfo_class_a', 'cfo_class_b', 'retail_permit', 'insurance', 'other')),
  storage_path text not null,
  content_type text not null,
  valid_until date,
  verified_by text
);
create index vendor_documents_vendor_idx on vendor_documents (vendor_id);

-- Mia's pre-vetting report (append-only): pass · review · not_yet, with evidence per check.
create table prevetting_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  checks jsonb not null,
  overall text not null check (overall in ('pass', 'review', 'not_yet'))
);
create index prevetting_reports_vendor_idx on prevetting_reports (vendor_id, created_at desc);

-- ---------- vendor sign-in ----------
-- One row per code sent. Live SMS codes are held by Twilio Verify, so code_hash is null for those;
-- email codes and log-mode SMS codes keep only a keyed hash. Lockout and rate limits are ours.
create table vendor_codes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  channel text not null check (channel in ('sms', 'email')),
  destination text not null,
  purpose text not null check (purpose in ('signin', 'verify')),
  vendor_id uuid references vendors(id),
  code_hash text,
  ip text,
  expires_at timestamptz not null,
  attempts int not null default 0,
  locked_until timestamptz,
  consumed_at timestamptz,
  invalidated_at timestamptz
);
create index vendor_codes_destination_idx on vendor_codes (destination, created_at desc);
create index vendor_codes_ip_idx on vendor_codes (ip, created_at desc);

-- Device sessions (data-model: auth_devices). Only the token's hash is stored.
create table auth_devices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_kind text not null check (user_kind in ('vendor', 'host')),
  user_id uuid not null,
  token_hash text not null unique,
  device_fingerprint text,
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index auth_devices_user_idx on auth_devices (user_kind, user_id);

-- Onboarding funnel events for vendors (flow 05 § Events) use funnel_events with session_id = vendor id.

do $$
declare t text;
begin
  foreach t in array array['vendor_sources', 'vendor_services', 'vendor_packages', 'portfolio_items', 'vendor_documents'] loop
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
  execute 'create trigger prevetting_reports_append_only before update or delete on prevetting_reports for each row execute function forbid_change()';
  foreach t in array array['vendor_sources', 'vendor_services', 'vendor_packages', 'portfolio_items', 'vendor_documents', 'prevetting_reports', 'vendor_codes', 'auth_devices'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Private bucket for vendor photos and permit documents. Files are served only through the app,
-- which checks the signed-in vendor (or the founder) first.
-- Skipped where Storage isn't running (CI starts Supabase without it).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('vendor-media', 'vendor-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
    on conflict (id) do nothing;
  end if;
end $$;
