-- Removing a pro from the ops console (decisions 2026-12-07).
-- A pro with job history is hidden, not deleted: removed_at marks them, and their contact details are wiped.
alter table vendors add column removed_at timestamptz;
alter table vendors add column removed_by text;

-- Chat (messages) and Mia's pre-vetting reports are append-only. A removal is the one time rows may go:
-- the server sets mastipop.erasing_pro = 'on' for that one transaction (set local), and only deletes
-- are allowed then. Updates are still refused, and every other append-only table is unchanged.
create or replace function forbid_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE'
     and tg_table_name in ('messages', 'prevetting_reports')
     and current_setting('mastipop.erasing_pro', true) = 'on' then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'P0001';
end $$;
