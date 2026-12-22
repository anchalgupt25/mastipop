-- Test runs before launch (decisions 2026-12-22): friends test the whole parents' flow on the live site
-- through a private tester link while planning is still off for the public.
-- bookings.test_run marks a party planned through that link: the family sees "Test run", pros are told
-- in every message, ops shows a Test tag and can cancel it at any stage, and reports leave it out.
alter table bookings add column test_run boolean not null default false;
-- hosts.tester_since: set when a tester's plan is saved to their email, so the same person can sign
-- back in from another device (a return link or sign-in code) and still reach planning.
alter table hosts add column tester_since timestamptz;
create index bookings_test_run_idx on bookings (test_run) where test_run;
