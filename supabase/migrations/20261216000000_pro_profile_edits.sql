-- Pros edit their profile any time (flow 05 "My profile", decisions 2026-12-14). Once approved, each change
-- waits here for the founder; clients keep seeing the approved profile until the founder approves it.
create table vendor_profile_edits (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vendor_id uuid not null references vendors (id),
  -- What changes: one field, a kind of work's specialties, an activity's ages, kids' seating,
  -- a price (added or changed), a price removed, or their work links.
  kind text not null check (kind in ('field', 'specialties', 'activity_ages', 'kids_seating', 'package', 'package_remove', 'links')),
  -- Which one: the field name, the area chip, the activity key, the package id (or 'new:<uuid>'); '' when one per pro.
  target text not null default '',
  -- The checked new value and the live value when it was asked, both as the pro would see them.
  proposed jsonb not null,
  previous jsonb,
  state text not null default 'PENDING' check (state in ('PENDING', 'APPROVED', 'DECLINED', 'WITHDRAWN')),
  version integer not null default 1,
  decided_at timestamptz,
  decided_by text,
  -- The founder's words to the pro when it isn't approved.
  note text
);
-- One waiting change per thing: a newer change replaces it.
create unique index vendor_profile_edits_one_pending on vendor_profile_edits (vendor_id, kind, target) where state = 'PENDING';
create index vendor_profile_edits_pending_idx on vendor_profile_edits (state, created_at) where state = 'PENDING';

-- Server-only, like the review thread.
alter table vendor_profile_edits enable row level security;

-- The review thread notes a change asked for ('change') and the founder's answer ('change_decided').
alter table vendor_review_notes drop constraint vendor_review_notes_kind_check;
alter table vendor_review_notes add constraint vendor_review_notes_kind_check
  check (kind in ('question', 'reply', 'approved', 'declined', 'message', 'photos', 'change', 'change_decided'));
