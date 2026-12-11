-- Pros manage their own photos at any point (flow 05, founder 2026-12-08).
-- A photo added after approval waits for the founder's check before clients see it.
alter table portfolio_items add column needs_check_at timestamptz;
create index portfolio_items_needs_check_idx on portfolio_items (vendor_id) where needs_check_at is not null;

-- The pro's "I updated my photos" line in the review thread, so the founder sees the change.
alter table vendor_review_notes drop constraint vendor_review_notes_kind_check;
alter table vendor_review_notes add constraint vendor_review_notes_kind_check
  check (kind in ('question', 'reply', 'approved', 'declined', 'message', 'photos'));
