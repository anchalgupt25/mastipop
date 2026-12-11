-- Flow 05 step 1d (founder 2026-12-11): ages per activity a pro runs. Keyed by the activity (a
-- SPECIALTIES id or the pro's own words): {safe_min, best_min, best_max} in whole years (0 = under 1,
-- 12 = 12+), or null when they skipped it. The app checks best_min >= safe_min and best_max >= best_min.
alter table vendor_services add column activity_ages jsonb not null default '{}'::jsonb;
