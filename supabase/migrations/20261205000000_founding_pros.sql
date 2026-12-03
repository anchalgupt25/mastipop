-- Founding pros (decisions.md 2026-12-03): the first pros the founder approves keep their whole price
-- until this local date (America/Los_Angeles). Null for everyone else.
alter table vendors add column founding_until date;
