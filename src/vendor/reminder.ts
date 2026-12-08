// Flow 05: a vendor who stops gets one reminder, about the next missing item only.
// A scheduled_jobs timer; processDueJobs runs it (tests drive it with a fake clock).
import { eq, sql } from "drizzle-orm";
import type { Senders } from "@/adapters";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { vendors } from "@/db/schema";
import { createVendorLink } from "@/auth/vendor";
import { logFunnel } from "@/intake/funnel";
import { scheduleJob, type JobHandler } from "@/jobs";
import { SITE_URL } from "@/site";
import type { Clock } from "@/time";
import { loadProfile } from "./load";
import { nextVendorStep, STEP_NEEDS } from "./steps";

export const REMINDER_JOB = "vendor_onboarding_reminder";

export function reminderHandler(deps: { db: Database; clock: Clock; config: Config; send: Senders }): JobHandler {
  return async (job) => {
    if (!job.entityId) return;
    const p = await loadProfile(deps.db, job.entityId);
    if (p.submitted || p.waitlisted || !["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(p.state)) return;
    const reminders = Number(p.flags.reminders_sent ?? 0);
    if (reminders >= deps.config.vendor_onboarding.max_reminders) return;

    const [v] = await deps.db.select({ lastActiveAt: vendors.lastActiveAt, contactName: vendors.contactName }).from(vendors).where(eq(vendors.id, p.id));
    const wait = deps.config.vendor_onboarding.reminder_after_hours * 3_600_000;
    const quietSince = deps.clock.now().getTime() - v.lastActiveAt.getTime();
    if (quietSince < wait) {
      // Still active: look again once they've been quiet long enough.
      await scheduleJob(deps.db, { kind: REMINDER_JOB, entity: "vendor", entityId: p.id, runAt: new Date(v.lastActiveAt.getTime() + wait) });
      return;
    }

    const step = nextVendorStep(p, deps.config);
    const next = STEP_NEEDS[step.id];
    const hi = v.contactName ? `Hi ${v.contactName.split(/\s+/)[0]}, it's Mia from MastiPop.` : "Hi, it's Mia from MastiPop.";
    const body = `${hi} Your MastiPop profile is coming along nicely. Whenever you have a minute, the next bit is ${next}. You can pick up right where you left off: ${SITE_URL}/pro/signin`;
    const subject = "Your MastiPop profile is coming along nicely";
    // Email first when they've confirmed one: it really goes out in live mode, where plain SMS is held.
    if (p.emailVerified && p.email) await deps.send.email({ to: p.email, template: "vendor_onboarding_reminder", subject, body });
    else if (p.phoneVerified && p.phone) await deps.send.sms({ to: p.phone, template: "vendor_onboarding_reminder", body });
    else if (p.contactEmail) {
      // The one email to an unconfirmed address (decisions 2026-12-08): the email they typed at step 0e,
      // with a single-use link straight back to this draft (signing in needs a confirmed email).
      const token = await createVendorLink(deps, p.id);
      const early = `${hi} Your MastiPop profile is saved. Whenever you have a minute, the next bit is ${next}. Pick up right where you left off: ${SITE_URL}/pro/r/${token}\n\nIf this wasn't you, just ignore this email. We won't send another.`;
      await deps.send.email({ to: p.contactEmail, template: "vendor_onboarding_reminder", subject: "Your MastiPop profile is saved", body: early });
    } else return; // no way to reach them yet

    await deps.db
      .update(vendors)
      .set({ onboardingFlags: sql`${vendors.onboardingFlags} || ${JSON.stringify({ reminders_sent: reminders + 1 })}::jsonb` })
      .where(eq(vendors.id, p.id));
    await logFunnel(deps.db, { sessionId: p.id, event: "vonb_drop", step: step.id, props: { last_step: step.id }, source: "server", at: deps.clock.now() });
  };
}
