-- Local and test seed data. Grows slice by slice (docs/data-model.md § Seed data).
-- Phone numbers only in +1 555 01xx; emails only @example.com.

-- Model per role.task, from docs/mia-agent-spec.md. Same values as src/mia defaultModelConfig.
insert into model_config (role_task, provider, model_id, effort) values
  ('host.chat', 'anthropic', 'claude-sonnet-5-5', 'low'),
  ('vendor.chat', 'anthropic', 'claude-sonnet-5-5', 'low'),
  ('vendor.classify', 'anthropic', 'claude-haiku-5-5', null),
  ('photo.tag', 'anthropic', 'claude-haiku-5-5', null),
  ('photo.rank', 'anthropic', 'claude-haiku-5-5', null),
  ('source.extract', 'anthropic', 'claude-sonnet-5-5', null),
  ('offline.evals_judge', 'anthropic', 'claude-opus-5-5', null)
on conflict (role_task) do nothing;

-- A few rows to look at in Studio (http://localhost:54323).
insert into hosts (id, name, email) values
  ('00000000-0000-4000-8000-000000000001', 'Test Host', 'host@example.com');
insert into bookings (id, host_id, party_date, venue_status) values
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', '2027-01-16', 'tentative');
insert into vendors (id, display_name) values
  ('00000000-0000-4000-8000-000000000201', 'Priya S.');
