// The founder reviews Mia's first pick before the parent sees it (decisions 2026-12-10): alerts and
// reminders with a fake clock and quiet hours, assign / replace / remove a pro with the decision logged,
// approve → the parent is emailed, after-hold swaps never cost more, busy pros and founder levels.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { config } from "@/config";
import { bookings, hosts, intakeSessions, jobs, packageDecisions, scheduledJobs, transitions, vendorServices, vendors } from "@/db/schema";
import { processDueJobs } from "@/jobs";
import type { Brief } from "@/intake/fields";
import { latestSnapshot } from "@/package/store";
import { approvePackage, holdDate } from "@/server/booking";
import { dueJobHandlers } from "@/server/jobs";
import { openPackage } from "@/server/package";
import { approveForHost, changePro, REVIEW_REMINDER_JOB, reviewView } from "@/server/package-review";
import { FakeClock, localDateTime, shiftDate } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const made: string[] = [];
afterAll(async () => {
  // This file's bookings stay in review; their reminders shouldn't pile up for the next run.
  if (made.length) await db.update(scheduledJobs).set({ state: "cancelled" }).where(and(inArray(scheduledJobs.entityId, made), eq(scheduledJobs.state, "pending")));
  await close();
});

beforeAll(() => {
  process.env.OPS_EMAILS = "ops@example.com";
  process.env.OPS_ALERT_EMAILS = "alerts-a@example.com,alerts-b@example.com";
  process.env.OPS_ALERT_PHONE = "+15550100199";
});

// Own party dates, so no other test's booked pros look busy (§1.4 rule 8).
let nextDay = 0;
const partyDate = () => shiftDate("2027-07-01", nextDay++);

const brief = (date: string): Brief => ({
  zip: "94538",
  occasion: "birthday",
  date,
  kids: 15,
  adults: 20,
  theme: "Jungle",
  child: { names: ["Test"] },
  priorities: { decor: { wish: "must_have" }, cake: { wish: "must_have" } },
  cake: { style: "theme", diet: ["eggless"] },
  budget_cents: 150000,
  budget_firm: false,
});

// 2 pm Pacific on a weekday, well before the party.
function setup(start = localDateTime("2027-05-04", "14:00")) {
  const clock = new FakeClock(start);
  const outbox = new MemoryOutbox();
  const deps = { db, clock, config, send: createSenders({ mode: "log", outbox }), includeSample: true };
  return { clock, outbox, deps };
}

async function finishedIntake(date = partyDate(), extra: Partial<Brief> = {}) {
  const [h] = await db.insert(hosts).values({ email: `review-${Math.random().toString(36).slice(2)}@example.com` }).returning({ id: hosts.id, email: hosts.email });
  const [b] = await db.insert(bookings).values({ brief: { ...brief(date), ...extra }, hostId: h.id, zip: "94538", partyDate: date, venueStatus: "booked", intakeCompletedAt: new Date() }).returning({ id: bookings.id });
  const [s] = await db.insert(intakeSessions).values({ bookingId: b.id, hostId: h.id }).returning({ id: intakeSessions.id });
  made.push(b.id);
  return { bookingId: b.id, sessionId: s.id, hostId: h.id, email: h.email!, date };
}

const stateOf = async (id: string) => (await db.select({ s: bookings.state }).from(bookings).where(eq(bookings.id, id)))[0].s;
const sent = (o: MemoryOutbox, template: string) => o.items.filter((m) => m.template === template);

describe("Mia's first pick waits for the founder", () => {
  it("the parent waits; the founder is emailed (and texted, held until texting is set up) with the booking number and link", async () => {
    const { deps, outbox, clock } = setup();
    const ids = await finishedIntake();
    const r = await openPackage(deps, ids);
    expect(r.status).toBe("in_review");
    if (r.status !== "in_review") return;
    expect(r.dueAt!.getTime() - clock.now().getTime()).toBe(48 * 3_600_000);
    expect(await stateOf(ids.bookingId)).toBe("PACKAGE_REVIEW");
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, ids.bookingId), eq(transitions.toState, "PACKAGE_REVIEW")));
    expect(t.actor).toBe("system");
    expect((await latestSnapshot(db, ids.bookingId))!.version).toBe(1);

    const emails = sent(outbox, "package_review_new").filter((m) => m.channel === "email");
    expect(emails.map((m) => m.to).sort()).toEqual(["alerts-a@example.com", "alerts-b@example.com"]);
    const [b] = await db.select({ ref: bookings.ref }).from(bookings).where(eq(bookings.id, ids.bookingId));
    expect(emails[0].subject).toContain(`#${b.ref}`);
    expect(emails[0].body).toContain(`/ops/bookings/${ids.bookingId}`);
    const texts = sent(outbox, "package_review_new").filter((m) => m.channel === "sms");
    expect(texts).toHaveLength(1);
    expect(texts[0].to).toBe("+15550100199");

    // Opening again: still waiting, nothing rebuilt, no second alert.
    expect((await openPackage(deps, ids)).status).toBe("in_review");
    expect(sent(outbox, "package_review_new").filter((m) => m.channel === "email")).toHaveLength(2);
  });

  it("reminds at 8 h, then every 4 h, never between 11:30 pm and 8 am, and stops once approved", async () => {
    const { deps, outbox, clock } = setup(); // starts Tue 2 pm
    const ids = await finishedIntake();
    await openPackage(deps, ids);
    // Only this booking's reminders (other tests' timers may run in the same step).
    const reminders = () => sent(outbox, "package_review_reminder").filter((m) => m.channel === "email" && m.to === "alerts-a@example.com" && m.body.includes(ids.bookingId));
    const run = () => processDueJobs(db, { clock, handlers: dueJobHandlers(deps), kinds: [REVIEW_REMINDER_JOB], limit: 500 });
    clock.advanceHours(7);
    await run();
    expect(reminders()).toHaveLength(0);
    clock.advanceHours(1); // 10 pm: 8 h
    await run();
    expect(reminders()).toHaveLength(1);
    clock.advanceHours(4); // 2 am: quiet, waits for 8 am
    await run();
    expect(reminders()).toHaveLength(1);
    clock.set(localDateTime("2027-05-05", "08:00"));
    await run();
    expect(reminders()).toHaveLength(2);
    expect(reminders()[1].subject).toContain("Reminder 2");

    const v = await reviewView(deps, ids.bookingId);
    expect((await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: v!.snapshotVersion, actor: "ops@example.com" })).ok).toBe(true);
    clock.advanceHours(12);
    await run();
    expect(reminders()).toHaveLength(2);
  });

  it("approve: the parent is emailed a link straight to the package and sees it; the decision is logged", async () => {
    const { deps, outbox } = setup();
    const ids = await finishedIntake();
    await openPackage(deps, ids);
    expect((await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: 99, actor: "ops@example.com" })).ok).toBe(false);
    expect((await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: 1, actor: "ops@example.com", note: "Good fit" })).ok).toBe(true);
    expect(await stateOf(ids.bookingId)).toBe("PACKAGE_SHOWN");
    const [mail] = sent(outbox, "package_ready");
    expect(mail.to).toBe(ids.email);
    expect(mail.body).toMatch(/\/plan\/r\/[A-Za-z0-9_-]+\?to=package/);
    expect(mail.body).not.toMatch(/\$\d/); // no prices in the email: they're on the package
    const r = await openPackage(deps, ids);
    expect(r.status).toBe("ok");
    const [d] = await db.select().from(packageDecisions).where(eq(packageDecisions.bookingId, ids.bookingId));
    expect(d).toMatchObject({ action: "approve", actor: "ops@example.com", note: "Good fit" });
    // Approving twice is turned away.
    expect((await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: 1, actor: "ops@example.com" })).ok).toBe(false);
  });
});

describe("package ready by text (flow 10 step 12b)", () => {
  it("a parent who asked for a text gets one with no prices and no one-time link; others get email only", async () => {
    const { deps, outbox } = setup();
    const ids = await finishedIntake(partyDate(), { text_me: { wanted: true, phone: "+14085550123" } });
    await openPackage(deps, ids);
    expect((await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: 1, actor: "ops@example.com" })).ok).toBe(true);
    const texts = sent(outbox, "package_ready").filter((m) => m.channel === "sms");
    expect(texts).toHaveLength(1);
    expect(texts[0].to).toBe("+14085550123");
    expect(texts[0].body).not.toMatch(/\$\d|\/plan\/r\//);

    const other = setup();
    const ids2 = await finishedIntake(partyDate(), { text_me: { wanted: false } });
    await openPackage(other.deps, ids2);
    await approveForHost(other.deps, { bookingId: ids2.bookingId, expectedVersion: 1, actor: "ops@example.com" });
    expect(sent(other.outbox, "package_ready").map((m) => m.channel)).toEqual(["email"]);
  });
});

describe("the founder changes pros", () => {
  it("replace, remove and assign: each a new version, logged with reasons and what the founder saw", async () => {
    const { deps } = setup();
    const ids = await finishedIntake();
    await openPackage(deps, ids);
    const v = (await reviewView(deps, ids.bookingId))!;
    const decor = v.areas.find((a) => a.area === "decor")!;
    expect(decor.current).not.toBeNull();
    const other = decor.candidates.find((c) => c.option.pkgId !== decor.current!.pkgId)!;
    expect(other).toBeTruthy();

    const replaced = await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: other.option.pkgId, expectedVersion: 1, reasons: ["Better style fit", "not a reason"], note: "Their pastel work", actor: "ops@example.com" });
    expect(replaced.ok).toBe(true);
    let snap = (await latestSnapshot(db, ids.bookingId))!;
    expect(snap.version).toBe(2);
    expect(snap.lines.find((l) => l.area === "decor")!.pkgId).toBe(other.option.pkgId);
    expect(snap.totalCents).toBe(snap.lines.reduce((s, l) => s + l.hostLineCents, 0));

    // A stale screen is turned away.
    expect((await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: decor.current!.pkgId, expectedVersion: 1, reasons: [], note: null, actor: "ops@example.com" })).ok).toBe(false);

    expect((await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: null, expectedVersion: 2, reasons: [], note: null, actor: "ops@example.com" })).ok).toBe(true);
    snap = (await latestSnapshot(db, ids.bookingId))!;
    expect(snap.lines.some((l) => l.area === "decor")).toBe(false);
    expect(snap.leftOut).toContainEqual({ area: "decor", reason: "no_pro" });

    expect((await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: decor.current!.pkgId, expectedVersion: 3, reasons: ["Better quality"], note: null, actor: "ops@example.com" })).ok).toBe(true);
    snap = (await latestSnapshot(db, ids.bookingId))!;
    expect(snap.lines.find((l) => l.area === "decor")!.pkgId).toBe(decor.current!.pkgId);

    const ds = await db.select().from(packageDecisions).where(eq(packageDecisions.bookingId, ids.bookingId));
    expect(ds.map((d) => d.action).sort()).toEqual(["assign", "remove", "replace"]);
    const rep = ds.find((d) => d.action === "replace")!;
    expect(rep.reasons).toEqual(["Better style fit"]); // only the listed reasons are kept
    expect(rep.note).toBe("Their pastel work");
    expect(rep.context).toMatchObject({ state: "PACKAGE_REVIEW", brief: { zip: "94538", kids: 15 } });
    expect((rep.context as { candidates: unknown[] }).candidates.length).toBeGreaterThan(1);

    // The review screen shows Mia's pick, the founder's decisions and the candidates.
    const after = (await reviewView(deps, ids.bookingId))!;
    expect(after.areas.find((a) => a.area === "decor")!.miaPick).not.toBeNull();
    expect(after.decisions).toHaveLength(3);
  });

  it("after the hold, a swap may never cost the parent more; a cheaper one cancels the old job and asks the new pro", async () => {
    const { deps } = setup();
    const ids = await finishedIntake();
    await openPackage(deps, ids);
    await approveForHost(deps, { bookingId: ids.bookingId, expectedVersion: 1, actor: "ops@example.com" });
    expect((await holdDate(deps, ids)).ok).toBe(true);
    expect((await approvePackage(deps, ids.bookingId, "ops@example.com")).ok).toBe(true);
    expect(await stateOf(ids.bookingId)).toBe("SOURCING");

    const v = (await reviewView(deps, ids.bookingId))!;
    expect(v.afterHold).toBe(true);
    const decor = v.areas.find((a) => a.area === "decor")!;
    const dearer = decor.candidates.find((c) => c.option.hostLineCents > decor.current!.hostLineCents);
    const cheaper = decor.candidates.find((c) => c.option.hostLineCents <= decor.current!.hostLineCents && c.option.pkgId !== decor.current!.pkgId);
    if (dearer) {
      const r = await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: dearer.option.pkgId, expectedVersion: v.snapshotVersion, reasons: [], note: null, actor: "ops@example.com" });
      expect(r).toMatchObject({ ok: false });
      expect((r as { reason: string }).reason).toMatch(/more than the parent agreed/);
    }
    expect(cheaper).toBeTruthy();
    expect((await changePro(deps, { bookingId: ids.bookingId, area: "decor", pkgId: cheaper!.option.pkgId, expectedVersion: v.snapshotVersion, reasons: ["Pro is busy"], note: null, actor: "ops@example.com" })).ok).toBe(true);
    const js = await db.select().from(jobs).where(and(eq(jobs.bookingId, ids.bookingId), eq(jobs.category, "decor")));
    expect(js.map((j) => j.state).sort()).toEqual(["CANCELLED", "SOURCING"]);
    expect(js.find((j) => j.state === "SOURCING")!.vendorPackageId).toBe(cheaper!.option.pkgId);
  });
});

describe("matching with the founder's levels and busy pros", () => {
  it("a pro already booked that day isn't picked, and shows as busy to the founder", async () => {
    const { deps } = setup();
    const first = await finishedIntake();
    await openPackage(deps, first);
    await approveForHost(deps, { bookingId: first.bookingId, expectedVersion: 1, actor: "ops@example.com" });
    await holdDate(deps, first);
    await approvePackage(deps, first.bookingId, "ops@example.com");
    const taken = (await latestSnapshot(db, first.bookingId))!.lines.find((l) => l.area === "decor")!;

    const second = await finishedIntake(first.date);
    await openPackage(deps, second);
    const snap = (await latestSnapshot(db, second.bookingId))!;
    expect(snap.lines.find((l) => l.area === "decor")?.vendorId).not.toBe(taken.vendorId);
    const v = (await reviewView(deps, second.bookingId))!;
    const busy = v.areas.find((a) => a.area === "decor")!.candidates.filter((c) => c.option.vendorId === taken.vendorId);
    expect(busy.length).toBeGreaterThan(0);
    expect(busy.every((c) => !c.eligible && c.blockers.includes("Busy that day"))).toBe(true);
  });

  it("the founder's level and tags reach the builder", async () => {
    const { deps } = setup();
    const [svc] = await db
      .select({ id: vendorServices.id, vendorId: vendorServices.vendorId, level: vendorServices.level, tags: vendorServices.tags })
      .from(vendorServices)
      .innerJoin(vendors, eq(vendors.id, vendorServices.vendorId))
      .where(and(eq(vendors.sample, true), eq(vendorServices.category, "decor")))
      .limit(1);
    try {
      await db.update(vendorServices).set({ level: "premium", tags: ["style:jungle"] }).where(eq(vendorServices.id, svc.id));
      const ids = await finishedIntake();
      await openPackage(deps, ids);
      const v = (await reviewView(deps, ids.bookingId))!;
      const c = v.areas.find((a) => a.area === "decor")!.candidates.find((x) => x.option.vendorId === svc.vendorId)!;
      expect(c.level).toBe("premium");
      expect(c.tags).toEqual(["style:jungle"]);
      expect(c.option.style).toBe(1);
    } finally {
      await db.update(vendorServices).set({ level: svc.level, tags: svc.tags }).where(eq(vendorServices.id, svc.id));
    }
  });
});
