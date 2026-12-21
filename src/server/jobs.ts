// The once-a-minute "process due jobs" step (R12): pg_cron + pg_net POST to /api/jobs/run with the
// CRON_SECRET; this checks the secret and runs every due timer. Tests call runDueJobs with a fake clock.
import { timingSafeEqual } from "node:crypto";
import type { Senders } from "@/adapters";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { processDueJobs, type JobHandler } from "@/jobs";
import type { Clock } from "@/time";
import { REMINDER_JOB, reminderHandler } from "@/vendor/reminder";
import { HOLD_EXPIRY_JOB, holdExpiryHandler } from "./booking";
import { REVIEW_REMINDER_JOB, reviewReminderHandler } from "./package-review";
import { CALENDAR_SYNC_JOB, googleSetup, runCalendarSync, type Fetch } from "@/vendor/google-calendar";
import { ASKS_AUTO_SEND_JOB, ASKS_REMINDER_JOB, asksAutoSendHandler, asksReminderHandler } from "./quote-approval";
import { QUOTE_EXPIRE_JOB, QUOTE_RELEASE_JOB, QUOTE_REMINDER_JOB, quoteExpireHandler, quoteReleaseHandler, quoteReminderHandler, type QuoteDeps } from "./quotes";

export type JobDeps = { db: Database; clock: Clock; config: Config; send: Senders; fetch?: Fetch } & Pick<QuoteDeps, "model" | "media" | "includeSample">;

/** Reads a pro's Google Calendar again. No Google keys in this build: nothing to read, the timer just ends. */
function calendarSyncHandler(deps: JobDeps): JobHandler {
  return async (job) => {
    const google = googleSetup(process.env, process.env.NEXT_PUBLIC_SITE_URL ?? "https://mastipop.com");
    if (!google || !job.entityId) return;
    const fetchFn: Fetch = deps.fetch ?? ((url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }));
    await runCalendarSync({ db: deps.db, clock: deps.clock, config: deps.config, google, fetch: fetchFn }, job.entityId);
  };
}

/** Every timer kind the app runs, and who handles it. */
export function dueJobHandlers(deps: JobDeps): Record<string, JobHandler> {
  return {
    [REMINDER_JOB]: reminderHandler(deps), [HOLD_EXPIRY_JOB]: holdExpiryHandler(deps), [REVIEW_REMINDER_JOB]: reviewReminderHandler(deps),
    [CALENDAR_SYNC_JOB]: calendarSyncHandler(deps),
    [QUOTE_REMINDER_JOB]: quoteReminderHandler(deps),
    [QUOTE_EXPIRE_JOB]: quoteExpireHandler(deps),
    [QUOTE_RELEASE_JOB]: quoteReleaseHandler(deps),
    [ASKS_REMINDER_JOB]: asksReminderHandler(deps),
    [ASKS_AUTO_SEND_JOB]: asksAutoSendHandler(deps),
  };
}

/** True only for "Bearer <CRON_SECRET>", compared in constant time. No secret set: nobody gets in. */
export function cronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 32 || !header) return false;
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(header);
  return got.length === want.length && timingSafeEqual(got, want);
}

export function runDueJobs(deps: JobDeps) {
  return processDueJobs(deps.db, { clock: deps.clock, handlers: dueJobHandlers(deps) });
}
