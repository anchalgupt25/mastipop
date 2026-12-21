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
import { ASKS_AUTO_SEND_JOB, ASKS_REMINDER_JOB, asksAutoSendHandler, asksReminderHandler } from "./quote-approval";
import { QUOTE_EXPIRE_JOB, QUOTE_RELEASE_JOB, QUOTE_REMINDER_JOB, quoteExpireHandler, quoteReleaseHandler, quoteReminderHandler, type QuoteDeps } from "./quotes";

export type JobDeps = { db: Database; clock: Clock; config: Config; send: Senders } & Pick<QuoteDeps, "model" | "media" | "includeSample">;

/** Every timer kind the app runs, and who handles it. */
export function dueJobHandlers(deps: JobDeps): Record<string, JobHandler> {
  return {
    [REMINDER_JOB]: reminderHandler(deps), [HOLD_EXPIRY_JOB]: holdExpiryHandler(deps), [REVIEW_REMINDER_JOB]: reviewReminderHandler(deps),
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
