-- Flow 10 part 4: extras offered switched off on the package (photography). A switched-on add-on is
-- also one of the snapshot's lines.
alter table package_snapshots add column add_ons jsonb not null default '[]';
