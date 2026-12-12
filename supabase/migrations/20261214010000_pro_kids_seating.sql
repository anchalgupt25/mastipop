-- Flow 05 step 1t (founder 2026-12-11): can an activity pro bring kids' tables and chairs when the venue
-- has none, and does it cost more. Asked once for the activities area.
-- venue_needs: {kids_seating: 'pro_brings' | 'venue_provides', seating_costs_more?: bool}.
alter table vendor_services add column venue_needs jsonb;
-- When it costs more, each activity price keeps both: its price with the venue's seating, and this extra
-- (integer cents) when the pro brings seating. Null otherwise.
alter table vendor_packages add column seating_extra_cents integer check (seating_extra_cents is null or seating_extra_cents > 0);
