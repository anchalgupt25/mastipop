-- Party makeup and hair styling (decisions 2026-12-07). Done at the pro's own place (a home parlor),
-- before the party: the host and family go to them.
alter table vendor_services drop constraint vendor_services_category_check;
alter table vendor_services add constraint vendor_services_category_check
  check (category in ('decor', 'activity', 'photography', 'cake', 'return_gift', 'rental', 'makeup', 'hair'));

-- Where clients come to them. Never shown to a host before booking (CLAUDE.md hard rule 5).
alter table vendors add column studio_address text;
