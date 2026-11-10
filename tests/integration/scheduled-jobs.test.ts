// Every timer is a row in scheduled_jobs. pg_cron calls processDueJobs every minute;
// tests call it directly with a fake clock and never sleep.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql as dsql } from "drizzle-orm";
import { scheduledJobs } from "@/db/schema";
import { cancelJob, processDueJobs, scheduleJob } from "@/jobs";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

// Each test uses its own job kind so tests don't see each other's rows.
let kind: string;
beforeEach(() => {
  kind = `test.${Math.random().toString(36).slice(2)}`;
});

const at = (iso: string) => new Date(iso);

describe("scheduled jobs", () => {
  it("runs a job once it's due, and only once", async () => {
    const clock = new FakeClock(at("2026-12-05T18:00:00Z"));
    const ran: string[] = [];
    const handlers = { [kind]: async (job: { id: string }) => void ran.push(job.id) };
    const id = await scheduleJob(db, { kind, runAt: at("2026-12-05T19:00:00Z") });

    expect(await processDueJobs(db, { clock, handlers, kinds: [kind] })).toMatchObject({ done: 0 });
    clock.advanceMinutes(60);
    expect(await processDueJobs(db, { clock, handlers, kinds: [kind] })).toMatchObject({ done: 1 });
    expect(await processDueJobs(db, { clock, handlers, kinds: [kind] })).toMatchObject({ done: 0 });
    expect(ran).toEqual([id]);
  });

  it("retries a failing job later, then marks it failed after max attempts", async () => {
    const clock = new FakeClock(at("2026-12-05T18:00:00Z"));
    const handlers = { [kind]: async () => { throw new Error("boom"); } };
    const id = await scheduleJob(db, { kind, runAt: clock.now(), maxAttempts: 2 });

    expect(await processDueJobs(db, { clock, handlers, kinds: [kind] })).toMatchObject({ retried: 1 });
    const [first] = await db.select().from(scheduledJobs).where(dsql`${scheduledJobs.id} = ${id}`);
    expect(first).toMatchObject({ state: "pending", attempts: 1, lastError: "boom" });
    expect(first.runAt.getTime()).toBeGreaterThan(clock.now().getTime());

    clock.advanceHours(1);
    expect(await processDueJobs(db, { clock, handlers, kinds: [kind] })).toMatchObject({ failed: 1 });
    const [last] = await db.select().from(scheduledJobs).where(dsql`${scheduledJobs.id} = ${id}`);
    expect(last).toMatchObject({ state: "failed", attempts: 2 });
  });

  it("a job with no handler fails clearly instead of being skipped forever", async () => {
    const clock = new FakeClock(at("2026-12-05T18:00:00Z"));
    const id = await scheduleJob(db, { kind, runAt: clock.now(), maxAttempts: 1 });
    await processDueJobs(db, { clock, handlers: {}, kinds: [kind] });
    const [row] = await db.select().from(scheduledJobs).where(dsql`${scheduledJobs.id} = ${id}`);
    expect(row.state).toBe("failed");
    expect(row.lastError).toMatch(/no handler/);
  });

  it("a cancelled job never runs", async () => {
    const clock = new FakeClock(at("2026-12-05T18:00:00Z"));
    let ran = 0;
    const id = await scheduleJob(db, { kind, runAt: clock.now() });
    await cancelJob(db, id);
    await processDueJobs(db, { clock, handlers: { [kind]: async () => void ran++ }, kinds: [kind] });
    expect(ran).toBe(0);
  });

  it("two runners at the same moment never run the same job twice", async () => {
    const clock = new FakeClock(at("2026-12-05T18:00:00Z"));
    let ran = 0;
    const handlers = { [kind]: async () => void ran++ };
    for (let i = 0; i < 10; i++) await scheduleJob(db, { kind, runAt: clock.now() });
    await Promise.all([1, 2, 3].map(() => processDueJobs(db, { clock, handlers, kinds: [kind] })));
    expect(ran).toBe(10);
  });
});
