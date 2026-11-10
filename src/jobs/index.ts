// Timers. Every timer is a scheduled_jobs row with a run_at time.
// In production pg_cron calls processDueJobs once a minute (wired in the first slice with a real timer);
// tests call it directly with a FakeClock.
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { scheduledJobs } from "@/db/schema";
import { systemClock, type Clock } from "@/time";

export type JobRow = typeof scheduledJobs.$inferSelect;
export type JobHandler = (job: JobRow) => Promise<void>;

export async function scheduleJob(
  db: Database,
  job: { kind: string; runAt: Date; entity?: string; entityId?: string; payload?: unknown; maxAttempts?: number },
): Promise<string> {
  const [row] = await db
    .insert(scheduledJobs)
    .values({
      kind: job.kind,
      runAt: job.runAt,
      entity: job.entity,
      entityId: job.entityId,
      payload: job.payload ?? null,
      maxAttempts: job.maxAttempts ?? 5,
    })
    .returning({ id: scheduledJobs.id });
  return row.id;
}

export async function cancelJob(db: Database, id: string): Promise<void> {
  await db
    .update(scheduledJobs)
    .set({ state: "cancelled" })
    .where(and(eq(scheduledJobs.id, id), eq(scheduledJobs.state, "pending")));
}

/** Minutes to wait before retry n (1, 2, 3…): 2, 4, 8 … capped at 60. */
function backoffMinutes(attempt: number): number {
  return Math.min(60, 2 ** attempt);
}

export async function processDueJobs(
  db: Database,
  opts: { clock?: Clock; handlers: Record<string, JobHandler>; kinds?: string[]; limit?: number },
): Promise<{ done: number; retried: number; failed: number }> {
  const clock = opts.clock ?? systemClock;
  const now = clock.now();
  const limit = opts.limit ?? 50;
  const kindFilter = opts.kinds ? sql`and kind in ${opts.kinds}` : sql``;

  // Claim due jobs. SKIP LOCKED means two runners never claim the same row.
  const claimed = (await db.execute(sql`
    update scheduled_jobs set state = 'running', locked_at = ${now.toISOString()}::timestamptz
    where id in (
      select id from scheduled_jobs
      where state = 'pending' and run_at <= ${now.toISOString()}::timestamptz ${kindFilter}
      order by run_at
      limit ${limit}
      for update skip locked
    )
    returning id
  `)) as unknown as { id: string }[];

  const result = { done: 0, retried: 0, failed: 0 };
  if (claimed.length === 0) return result;

  const jobs = await db.select().from(scheduledJobs).where(inArray(scheduledJobs.id, claimed.map((r) => r.id)));
  for (const job of jobs) {
    const handler = opts.handlers[job.kind];
    try {
      if (!handler) throw new Error(`no handler for job kind "${job.kind}"`);
      await handler(job);
      await db.update(scheduledJobs).set({ state: "done", doneAt: clock.now(), attempts: job.attempts + 1 }).where(eq(scheduledJobs.id, job.id));
      result.done++;
    } catch (err) {
      const attempts = job.attempts + 1;
      const message = err instanceof Error ? err.message : String(err);
      if (attempts >= job.maxAttempts) {
        await db.update(scheduledJobs).set({ state: "failed", attempts, lastError: message }).where(eq(scheduledJobs.id, job.id));
        result.failed++;
      } else {
        const runAt = new Date(clock.now().getTime() + backoffMinutes(attempts) * 60000);
        await db.update(scheduledJobs).set({ state: "pending", attempts, lastError: message, runAt }).where(eq(scheduledJobs.id, job.id));
        result.retried++;
      }
    }
  }
  return result;
}
