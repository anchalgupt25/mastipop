-- Slice 3 (part): the founder's New pros board. How each pro wants to hear from us (text or WhatsApp,
-- asked at the end of sign-up), and the review thread between the founder and the pro.
alter table vendors add column contact_channel text check (contact_channel in ('sms', 'whatsapp'));
alter table vendors add column job_alerts_ok_at timestamptz;
-- Pros who already said OK to WhatsApp alerts keep WhatsApp.
update vendors set contact_channel = 'whatsapp', job_alerts_ok_at = whatsapp_opt_in_at where whatsapp_opt_in is true and contact_channel is null;

create table vendor_review_notes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id uuid not null references vendors(id),
  author text not null check (author in ('founder', 'pro')),
  author_email text,
  kind text not null check (kind in ('question', 'reply', 'approved', 'declined', 'message')),
  body text not null,
  document_id uuid references vendor_documents(id),
  sent_via text[] not null default '{}'
);
create index vendor_review_notes_vendor_idx on vendor_review_notes (vendor_id, created_at);
alter table vendor_review_notes enable row level security;

-- Local test runs leave many test pros behind; `pnpm db:clean-test-pros` marks them so the board
-- hides them. Nothing is deleted (several vendor tables are append-only). Never set in production.
alter table vendors add column test_data boolean not null default false;
