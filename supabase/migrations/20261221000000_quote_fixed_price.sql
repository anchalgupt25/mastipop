-- Flow 10, fixed-price ask (decisions 2026-12-20). Pros no longer type a price: Mia matches the
-- family's picture to a setup on the pro's own price list and code reads its price (offer_sizes).
-- Changes are sorted small or large, written in plain words for the family, and an answer only
-- counts once the pro taps "Yes, it all works" (confirmed_at). released_at: the pro was told they're
-- free after quotes.pro_hold_hours without a hold.

alter table quote_requests
  add column offer_sizes jsonb,
  add column confirmed_at timestamptz,
  add column released_at timestamptz;

comment on column quote_requests.offer_sizes is
  'Per size: [{"key":"full_cents","cents":55000,"pkgId":"…","setup":"…"}]. Read from the pro''s rate card; never typed by the pro.';

alter table quote_items
  add column change_size text check (change_size in ('small', 'large')),
  add column family_words text check (char_length(family_words) <= 300);

-- CONFIRMED: the pro tapped "Yes, it all works" (only these are used). RELEASED: told they're free
-- after quotes.pro_hold_hours without a hold.
alter table quote_requests drop constraint quote_requests_state_check;
alter table quote_requests add constraint quote_requests_state_check
  check (state in ('SENT', 'ANSWERED', 'CONFIRMED', 'RELEASED', 'DECLINED', 'EXPIRED', 'CANCELLED'));
