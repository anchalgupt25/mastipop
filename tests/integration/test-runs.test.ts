// Test runs before launch (decisions 2026-12-22) on the database: a tester's party is marked, saving it to
// an email makes the account a tester, the pro's view says so, and Cancel test run cancels open asks and
// jobs, moves the booking to CANCELLED and tells only the pros who heard about it. Real families are refused.
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { config } from "@/config";
import { bookings, hosts, jobs, quoteRequests, transitions, vendors } from "@/db/schema";
import { attachToHost, startIntake } from "@/intake/session";
import { proQuote, TEST_RUN_LINE } from "@/server/quotes";
import { cancelTestRun } from "@/server/test-runs";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const pros: string[] = [];
afterAll(async () => {
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  await close();
});
const clock = new FakeClock(localDateTime("2027-02-01", "10:00"));
const outbox = new MemoryOutbox();
const deps = { db, clock, config, send: createSenders({ mode: "log", outbox }) };

async function pro(n: number) {
  const tag = `${Date.now()}-${n}-${Math.random().toString(36).slice(2, 6)}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: `Testrun Pro${n}`, businessName: `Testrun ${tag}`, displayName: "Testrun Pro", onboardingState: "ACTIVE", city: "Fremont", categories: ["decor"], email: `testrun-${tag}@example.com`, emailVerifiedAt: clock.now() })
    .returning({ id: vendors.id });
  pros.push(v.id);
  return v.id;
}

async function testBooking(state = "SOURCING", testRun = true) {
  const [b] = await db.insert(bookings).values({ state, testRun, zip: "94538", partyDate: "2027-03-06", timeOfDay: "afternoon", brief: { date: "2027-03-06", zip: "94538" } }).returning();
  return b;
}
const ask = (bookingId: string, vendorId: string, state: string) =>
  db.insert(quoteRequests).values({ bookingId, area: "decor", vendorId, state, sentAt: clock.now(), replyBy: new Date(clock.now().getTime() + 86_400_000) }).returning().then((r) => r[0]);

describe("marking test runs", () => {
  it("a tester's party is a test run, and saving it to an email makes the account a tester", async () => {
    const s = await startIntake(deps, { source: "direct", utm: {}, testRun: true });
    const [b] = await db.select().from(bookings).where(eq(bookings.id, s.bookingId));
    expect(b.testRun).toBe(true);
    const plain = await startIntake(deps, { source: "direct", utm: {} });
    expect((await db.select().from(bookings).where(eq(bookings.id, plain.bookingId)))[0].testRun).toBe(false);

    const [h] = await db.insert(hosts).values({ email: `tester-${Date.now()}@example.com` }).returning();
    await attachToHost(deps, { sessionId: s.sessionId, hostId: h.id });
    expect((await db.select().from(hosts).where(eq(hosts.id, h.id)))[0].testerSince).toBeInstanceOf(Date);
    // A real family's plan never makes them a tester.
    const [h2] = await db.insert(hosts).values({ email: `family-${Date.now()}@example.com` }).returning();
    await attachToHost(deps, { sessionId: plain.sessionId, hostId: h2.id });
    expect((await db.select().from(hosts).where(eq(hosts.id, h2.id)))[0].testerSince).toBeNull();
  });

  it("the pro's job screen knows it's a test run", async () => {
    const v = await pro(0);
    const b = await testBooking("PACKAGE_REVIEW");
    const r = await ask(b.id, v, "SENT");
    expect((await proQuote(deps, v, r.id))?.testRun).toBe(true);
  });
});

describe("Cancel test run", () => {
  it("cancels open asks and jobs, cancels the booking and tells only the pros who heard about it", async () => {
    const [drafted, sent, confirmed, declined, booked] = await Promise.all([pro(1), pro(2), pro(3), pro(4), pro(5)]);
    const b = await testBooking("SOURCING");
    const a1 = await ask(b.id, drafted, "DRAFT");
    const a2 = await ask(b.id, sent, "SENT");
    const a3 = await ask(b.id, confirmed, "CONFIRMED");
    const a4 = await ask(b.id, declined, "DECLINED");
    const [j] = await db.insert(jobs).values({ bookingId: b.id, category: "cake", state: "HELD", vendorId: booked }).returning();

    const r = await cancelTestRun(deps, b.id, "ops@example.com");
    expect(r).toEqual({ ok: true, told: 3 });
    const states = Object.fromEntries((await db.select().from(quoteRequests).where(eq(quoteRequests.bookingId, b.id))).map((x) => [x.id, x.state]));
    expect(states).toEqual({ [a1.id]: "CANCELLED", [a2.id]: "CANCELLED", [a3.id]: "CANCELLED", [a4.id]: "DECLINED" });
    expect((await db.select().from(jobs).where(eq(jobs.id, j.id)))[0].state).toBe("CANCELLED");
    expect((await db.select().from(bookings).where(eq(bookings.id, b.id)))[0].state).toBe("CANCELLED");
    const [t] = await db.select().from(transitions).where(eq(transitions.entityId, b.id));
    expect(t).toMatchObject({ toState: "CANCELLED", actor: "founder", reason: "test run cancelled by ops@example.com" });

    const told = outbox.items.filter((m) => m.template === "test_run_cancelled");
    const emails = await db.select({ id: vendors.id, email: vendors.email }).from(vendors).where(inArray(vendors.id, [drafted, sent, confirmed, declined, booked]));
    const to = (id: string) => emails.find((e) => e.id === id)!.email;
    expect(told.map((m) => m.to).sort()).toEqual([to(sent), to(confirmed), to(booked)].sort());
    for (const m of told) {
      expect(m.body).toContain(TEST_RUN_LINE);
      expect(m.body).toMatch(/The test (decor|cake) job on Sat, Mar 6, afternoon is now cancelled, so there's nothing to do\. Thank you for helping us test\./);
      expect(m.subject).toMatch(/^Test run: the (decor|cake) job is cancelled$/);
    }
    // Twice is harmless.
    expect(await cancelTestRun(deps, b.id, "ops@example.com")).toEqual({ ok: false, reason: "This test run is already finished." });
  });

  it("never cancels a real family's booking", async () => {
    const b = await testBooking("SOURCING", false);
    expect(await cancelTestRun(deps, b.id, "ops@example.com")).toEqual({ ok: false, reason: "Only test runs can be cancelled here." });
    expect((await db.select().from(bookings).where(eq(bookings.id, b.id)))[0].state).toBe("SOURCING");
  });
});
