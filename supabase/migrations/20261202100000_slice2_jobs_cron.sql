-- R12: run every due timer once a minute. pg_cron calls public.run_due_jobs(), which POSTs to the
-- app's /api/jobs/run with the CRON_SECRET. Both values live in Supabase Vault, never in git:
--   select vault.create_secret('https://mastipop.com/api/jobs/run', 'jobs_run_url');
--   select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'cron_secret');
-- Until both are set (local dev, previews), the function does nothing.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.run_due_jobs() returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_url text;
  secret text;
begin
  select decrypted_secret into run_url from vault.decrypted_secrets where name = 'jobs_run_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if run_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := run_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

-- Not callable through the public API: only pg_cron (as postgres) runs it.
revoke all on function public.run_due_jobs() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'process-due-jobs';
select cron.schedule('process-due-jobs', '* * * * *', 'select public.run_due_jobs()');
