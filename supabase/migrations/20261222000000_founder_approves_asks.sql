-- Founder approves job asks before they go out (decisions 2026-12-21). Mia plans who to ask and at
-- what price; the asks wait as DRAFT until the founder taps Send, or until quotes.founder_auto_send_hours
-- pass with no answer (then Mia sends them as planned). The founder can change a price, remove or add a
-- pro, and add a note the pros see, before sending.

alter table quote_requests drop constraint quote_requests_state_check;
alter table quote_requests add constraint quote_requests_state_check
  check (state in ('DRAFT', 'SENT', 'ANSWERED', 'CONFIRMED', 'RELEASED', 'DECLINED', 'EXPIRED', 'CANCELLED'));

alter table quote_requests
  add column founder_note text check (char_length(founder_note) <= 500);

comment on column quote_requests.founder_note is
  'The founder''s note to the pro, shown on the ask in the app and in the email. Never the family''s name, contact or budget.';

alter table bookings
  add column asks_ready_at timestamptz,
  add column asks_auto_send_at timestamptz,
  add column asks_sent_at timestamptz,
  add column asks_sent_by text;

comment on column bookings.asks_ready_at is 'Mia''s planned job asks are waiting for the founder (decisions 2026-12-21).';
comment on column bookings.asks_auto_send_at is 'If the founder hasn''t sent them by then, Mia sends the asks as planned.';
comment on column bookings.asks_sent_by is '"founder:<email>", or "auto" when Mia sent them after the wait.';
