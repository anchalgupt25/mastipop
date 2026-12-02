-- Slice 7a: the pilot pro price table in /ops (flow 09), entered by the founder by hand or imported
-- from the rate-card workbook. Same rows the pro app and the package builder use.

-- The workbook's Vendor ID (V01, V02, …), so an import updates the same pro instead of adding a new one.
alter table vendors add column sheet_id text;
create unique index vendors_sheet_id_idx on vendors (sheet_id) where sheet_id is not null;
-- The workbook's "Main category" label and "Open to custom or themed work?".
alter table vendors add column sheet_category text;
alter table vendors add column open_to_custom boolean;

-- Option-level details from the Options tab.
alter table vendor_packages add column specialties text[] not null default '{}';
alter table vendor_packages add column sheet_category text;
alter table vendor_packages add column ages_text text;
alter table vendor_packages add column duration_min integer;
alter table vendor_packages add column photo_links text[] not null default '{}';
alter table vendor_packages add column photos_ok boolean not null default false;
alter table vendor_packages add column notes text;

-- Who changed what in /ops (flow 09: "edit with an audit row").
create table ops_audit (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  entity text not null,
  entity_id uuid,
  detail jsonb not null default '{}'
);
create index ops_audit_entity_idx on ops_audit (entity, entity_id, at desc);
alter table ops_audit enable row level security;
