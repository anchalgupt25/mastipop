// Flow 03 after the package: Hold my date → founder approves → each pro confirms → Book → payments,
// with business-rules §2 (20/50/30 on what MastiPop collects) and §1.6 (Class A cake paid directly).
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { config as baseConfig } from "@/config";

// These cover the package as the parent sees it; the founder review step has its own tests (package-review.test.ts).
const config = { ...baseConfig, package_review: { ...baseConfig.package_review, enabled: false } };
import { bookings, hosts, intakeSessions, jobs, payments, scheduledJobs, transitions } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { processDueJobs } from "@/jobs";
import { latestSnapshot } from "@/package/store";
import { HOLD_EXPIRY_JOB, approvePackage, bakerToPay, book, bookingJobs, confirmPro, holdDate, holdExpiryHandler, hostPaidBaker, recordPayment } from "@/server/booking";
import { chooseOption, openPackage } from "@/server/package";
import { FakeClock, shiftDate } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);
process.env.OPS_EMAILS = "ops@example.com";

function setup() {
  const clock = new FakeClock(new Date("2027-01-05T18:00:00Z"));
  const outbox = new MemoryOutbox();
  const deps = { db, clock, config, send: createSenders({ mode: "log", outbox }) };
  return { clock, outbox, deps };
}

// Fremont, with an eggless theme cake: the sample Class A home baker is the only fit.
// Each booking gets its own party date: a booked pro is busy that day for every other party (§1.4 rule 8).
let nextDay = 0;
const partyDate = () => shiftDate("2027-03-01", nextDay++);

const brief = (venue: "booked" | "tentative", date: string): Brief => ({
  venue_status: venue,
  zip: "94538",
  occasion: "birthday",
  date,
  kids: 15,
  adults: 20,
  theme: "Jungle",
  child: { names: ["Test"] },
  priorities: { decor: { wish: "must_have" }, cake: { wish: "must_have" } },
  cake: { style: "theme", diet: ["eggless"] },
  budget_cents: 120000,
  budget_firm: false,
});

async function shownPackage(deps: ReturnType<typeof setup>["deps"], venue: "booked" | "tentative" = "booked") {
  const date = partyDate();
  const [h] = await db.insert(hosts).values({ email: `host-${Math.random().toString(36).slice(2)}@example.com` }).returning({ id: hosts.id });
  const [b] = await db
    .insert(bookings)
    .values({ brief: brief(venue, date), hostId: h.id, zip: "94538", partyDate: date, venueStatus: venue, intakeCompletedAt: new Date() })
    .returning({ id: bookings.id });
  const [s] = await db.insert(intakeSessions).values({ bookingId: b.id, hostId: h.id }).returning({ id: intakeSessions.id });
  const ids = { bookingId: b.id, sessionId: s.id, hostId: h.id };
  const r = await openPackage(deps, ids);
  if (r.status !== "ok") throw new Error(r.status);
  return { ids, snapshot: r.snapshot };
}

const state = async (id: string) => (await db.select({ s: bookings.state }).from(bookings).where(eq(bookings.id, id)))[0].s;

describe("hold → approve → confirm → book", () => {
  it("Hold my date holds this package, promises an answer in 24 h, and tells the founder", async () => {
    const { deps, outbox } = setup();
    const { ids, snapshot } = await shownPackage(deps);
    expect(await holdDate(deps, ids)).toEqual({ ok: true });
    const [b] = await db.select().from(bookings).where(eq(bookings.id, ids.bookingId));
    expect(b.state).toBe("HELD");
    expect(b.heldVersion).toBe(snapshot.version);
    expect(b.promisedAt!.getTime() - deps.clock.now().getTime()).toBe(config.timers.promise_hours_after_hold * 3_600_000);
    expect(b.ref).toMatch(/^MP-[0-9A-F]{6}$/);
    expect(outbox.items).toContainEqual(expect.objectContaining({ to: "ops@example.com", template: "package_held" }));
    // Nothing is asked of any pro until the founder approves.
    expect(await db.select().from(jobs).where(eq(jobs.bookingId, ids.bookingId))).toHaveLength(0);
    // Once held, the package can't be changed by swapping options.
    expect(await holdDate(deps, ids)).toMatchObject({ ok: false });
  });

  it("the full path to booked, with the payment plan on what MastiPop collects and the cake paid to the baker", async () => {
    const { deps, clock } = setup();
    const { ids, snapshot } = await shownPackage(deps);
    await holdDate(deps, ids);
    expect(await approvePackage(deps, ids.bookingId, "ops@example.com")).toEqual({ ok: true });
    expect(await state(ids.bookingId)).toBe("SOURCING");
    const lines = await bookingJobs(db, ids.bookingId);
    expect(lines.map((l) => l.area)).toEqual(snapshot.lines.map((l) => l.area));
    expect(lines.every((l) => l.state === "SOURCING")).toBe(true);

    expect(await book(deps, ids)).toMatchObject({ ok: false, reason: expect.stringMatching(/confirmed/) });
    await confirmPro(deps, lines[0].jobId, "ops@example.com");
    expect(await state(ids.bookingId)).toBe("SOURCING");
    await confirmPro(deps, lines[1].jobId, "ops@example.com");
    const [b] = await db.select().from(bookings).where(eq(bookings.id, ids.bookingId));
    expect(b.state).toBe("CONFIRMED");
    expect(b.holdUntil!.getTime() - clock.now().getTime()).toBe(config.timers.hold_after_all_confirmed_hours * 3_600_000);

    clock.advanceHours(2);
    expect(await book(deps, ids)).toEqual({ ok: true });
    expect(await state(ids.bookingId)).toBe("BOOKED");
    expect((await bookingJobs(db, ids.bookingId)).every((l) => l.state === "BOOKED")).toBe(true);

    const ps = await db.select().from(payments).where(eq(payments.bookingId, ids.bookingId));
    const toUs = ps.filter((p) => p.payee === "mastipop");
    expect(toUs.map((p) => p.kind).sort()).toEqual(["deposit", "party_day", "pre_party"]);
    expect(toUs.reduce((s, p) => s + p.amountCents, 0)).toBe(snapshot.collectedCents);
    expect(toUs.find((p) => p.kind === "deposit")!.amountCents).toBe(Math.round(snapshot.collectedCents * 0.2));
    const direct = ps.find((p) => p.kind === "direct")!;
    expect(direct.amountCents).toBe(snapshot.paidDirectCents);
    expect(snapshot.paidDirectCents).toBeGreaterThan(0);

    // Pay your baker: only after booking; the host says they've paid, the founder records the baker's yes.
    const baker = await bakerToPay(db, ids.bookingId);
    expect(baker).toMatchObject({ amountCents: snapshot.paidDirectCents, hostPaid: false });
    await hostPaidBaker(deps, ids.bookingId);
    expect((await bakerToPay(db, ids.bookingId))!.hostPaid).toBe(true);
  });

  it("Book needs a booked venue", async () => {
    const { deps } = setup();
    const { ids } = await shownPackage(deps, "tentative");
    await holdDate(deps, ids);
    await approvePackage(deps, ids.bookingId, "ops@example.com");
    for (const l of await bookingJobs(db, ids.bookingId)) await confirmPro(deps, l.jobId, "ops@example.com");
    expect(await book(deps, ids)).toMatchObject({ ok: false, reason: expect.stringMatching(/venue/) });
    await db.update(bookings).set({ venueStatus: "booked" }).where(eq(bookings.id, ids.bookingId));
    expect(await book(deps, ids)).toEqual({ ok: true });
  });

  it("an unbooked hold is let go 48 h after every pro said yes", async () => {
    const { deps, clock } = setup();
    const { ids } = await shownPackage(deps);
    await holdDate(deps, ids);
    await approvePackage(deps, ids.bookingId, "ops@example.com");
    for (const l of await bookingJobs(db, ids.bookingId)) await confirmPro(deps, l.jobId, "ops@example.com");
    const [job] = await db.select().from(scheduledJobs).where(and(eq(scheduledJobs.kind, HOLD_EXPIRY_JOB), eq(scheduledJobs.entityId, ids.bookingId)));
    expect(job).toBeDefined();
    clock.advanceHours(config.timers.hold_after_all_confirmed_hours - 1);
    await processDueJobs(db, { clock, handlers: { [HOLD_EXPIRY_JOB]: holdExpiryHandler(deps) }, kinds: [HOLD_EXPIRY_JOB] });
    expect(await state(ids.bookingId)).toBe("CONFIRMED");
    clock.advanceHours(1);
    await processDueJobs(db, { clock, handlers: { [HOLD_EXPIRY_JOB]: holdExpiryHandler(deps) }, kinds: [HOLD_EXPIRY_JOB] });
    expect(await state(ids.bookingId)).toBe("EXPIRED");
    expect(await book(deps, ids)).toMatchObject({ ok: false });
  });

  it("a package changed after the hold can't be approved", async () => {
    const { deps } = setup();
    const { ids, snapshot } = await shownPackage(deps);
    await holdDate(deps, ids);
    // Simulate a later version (the screen blocks swaps once held; this guards the founder's approve).
    const other = snapshot.options.decor?.[0];
    if (other) {
      await db.update(bookings).set({ state: "PACKAGE_SHOWN" }).where(eq(bookings.id, ids.bookingId));
      await chooseOption(deps, { ...ids, area: "decor", pkgId: other.pkgId, expectedVersion: snapshot.version });
      await db.update(bookings).set({ state: "HELD" }).where(eq(bookings.id, ids.bookingId));
      expect(await approvePackage(deps, ids.bookingId, "ops@example.com")).toMatchObject({ ok: false });
      expect((await latestSnapshot(db, ids.bookingId))!.version).toBe(snapshot.version + 1);
    }
  });
});

describe("the money ledger", () => {
  it("a payment is recorded with the Zelle reference, at the amount due", async () => {
    const { deps } = setup();
    const { ids } = await shownPackage(deps);
    await holdDate(deps, ids);
    await approvePackage(deps, ids.bookingId, "ops@example.com");
    for (const l of await bookingJobs(db, ids.bookingId)) await confirmPro(deps, l.jobId, "ops@example.com");
    await book(deps, ids);
    const [dep] = await db.select().from(payments).where(and(eq(payments.bookingId, ids.bookingId), eq(payments.kind, "deposit")));
    expect(await recordPayment(deps, { paymentId: dep.id, reference: "", amountCents: dep.amountCents, actor: "ops@example.com" })).toMatchObject({ ok: false, reason: expect.stringMatching(/confirmation/) });
    expect(await recordPayment(deps, { paymentId: dep.id, reference: "ZL123", amountCents: dep.amountCents - 100, actor: "ops@example.com" })).toMatchObject({ ok: false, reason: expect.stringMatching(/amount due/) });
    expect(await recordPayment(deps, { paymentId: dep.id, reference: "ZL123", amountCents: dep.amountCents, actor: "ops@example.com" })).toEqual({ ok: true });
    const [after] = await db.select().from(payments).where(eq(payments.id, dep.id));
    expect(after).toMatchObject({ status: "received", reference: "ZL123", recordedBy: "ops@example.com" });
    // Every booking change was logged through transition().
    const log = await db.select({ to: transitions.toState }).from(transitions).where(and(eq(transitions.entity, "booking"), eq(transitions.entityId, ids.bookingId)));
    expect(log.map((l) => l.to)).toEqual(["PACKAGE_SHOWN", "HELD", "APPROVED", "SOURCING", "CONFIRMED", "BOOKED"]);
  });
});
