// Founder approves job asks before they go out (decisions 2026-12-21), on the database: Mia's planned
// asks wait as DRAFT and nothing reaches a pro; both founder addresses get the summary at once; the
// founder can change a price (never above the family's agreed price; a reason when it differs from the
// pro's list), remove or add a pro, and add a note; Send sends once. With no answer, reminders go at
// 2 h then every 4 h, and Mia sends them as planned after 12 h (moved past the quiet hours).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { config } from "@/config";
import { bookings, inspirationPhotos, opsAudit, quoteRequests, scheduledJobs, transitions, vendorPackages, vendors, vendorServices } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { addAsk, askPlan, asksAutoSendHandler, asksReminderHandler, removeAsk, sendAsks, setAskNote, setAskPrice, ASKS_AUTO_SEND_JOB, ASKS_REMINDER_JOB } from "@/server/quote-approval";
import { proQuote, startQuoteRound } from "@/server/quotes";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const pros: string[] = [];
const bookingIds: string[] = [];
afterAll(async () => {
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  if (bookingIds.length) {
    const ids = (await db.select({ id: quoteRequests.id }).from(quoteRequests).where(inArray(quoteRequests.bookingId, bookingIds))).map((r) => r.id);
    await db.update(scheduledJobs).set({ state: "cancelled" }).where(and(inArray(scheduledJobs.entityId, [...ids, ...bookingIds]), eq(scheduledJobs.state, "pending")));
  }
  await close();
});
beforeAll(() => {
  process.env.OPS_ALERT_EMAILS = "mastipopadmin@example.com, second-founder@example.com";
});

const ZIP = "94583"; // San Ramon: no other test's pros serve it
const on = { ...config, quotes: { ...config.quotes, founder_approves_asks: true, founder_auto_send_hours: 12, founder_first_reminder_hours: 2, founder_reminder_every_hours: 4 } };

function setup(start: string) {
  const clock = new FakeClock(localDateTime("2027-03-02", start));
  const outbox = new MemoryOutbox();
  const send = createSenders({ mode: "log", outbox });
  return { clock, outbox, deps: { db, clock, config: on, send, includeSample: false } };
}

async function pro(n: number, prices: number[], extra: Partial<typeof vendors.$inferInsert> = {}) {
  const tag = `${Date.now()}-${n}-${Math.random().toString(36).slice(2, 6)}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: `Gate Pro${n}`, businessName: `Gate Pro ${tag}`, displayName: `Gate Pro ${n}`, onboardingState: "ACTIVE", city: "San Ramon", categories: ["decor"], serviceArea: { cities: ["San Ramon"] }, email: `gate-${tag}@example.com`, ...extra })
    .returning({ id: vendors.id });
  const [s] = await db.insert(vendorServices).values({ vendorId: v.id, category: "decor", level: "standard" }).returning({ id: vendorServices.id });
  for (const [i, cents] of prices.entries()) await db.insert(vendorPackages).values({ serviceId: s.id, name: `Setup ${i + 1}`, priceRule: "flat", baseCents: cents, publicPriceCents: cents, confirmedAt: new Date() });
  pros.push(v.id);
  return v.id;
}

async function booking(clock: FakeClock) {
  const [b] = await db.insert(bookings).values({ state: "PACKAGE_REVIEW", zip: ZIP, partyDate: "2027-05-08", timeOfDay: "afternoon", reviewDueAt: new Date(clock.now().getTime() + 48 * 3_600_000) }).returning({ id: bookings.id });
  bookingIds.push(b.id);
  const [p] = await db.insert(inspirationPhotos).values({ bookingId: b.id, area: "decor", storagePath: `inspiration/${b.id}/p`, contentType: "image/png", sha256: `gate-${b.id}` }).returning({ id: inspirationPhotos.id });
  const brief: Brief = {
    zip: ZIP,
    occasion: "birthday",
    child: { name: "Arjun", age_turning: 5 },
    date: "2027-05-08",
    time_of_day: "afternoon",
    kids: 14,
    adults: 20,
    kids_ages: ["3-5"],
    theme: "Jungle",
    priorities: { decor: { wish: "must_have", rating: 5 } },
    inspiration_decor: { photos: [{ id: p.id, note: "Love the green arch" }], fidelity: "close" },
    estimate_decor: { answer: "ok", estimate_cents: 60000, middle_cents: 50000, agreed_cents: 60000 },
    top_priority: { first: "likeness", second: "price" },
    budget_cents: 150000,
    budget_firm: false,
  } as unknown as Brief;
  await db.update(bookings).set({ brief: brief as Record<string, unknown> }).where(eq(bookings.id, b.id));
  return b.id;
}

const mine = <T extends { vendorId: string }>(rows: T[]): T[] => rows.filter((r) => pros.includes(r.vendorId));
const jobsFor = (bookingId: string, kind: string) => db.select().from(scheduledJobs).where(and(eq(scheduledJobs.entityId, bookingId), eq(scheduledJobs.kind, kind), eq(scheduledJobs.state, "pending")));

describe("asks wait for the founder", () => {
  it("plans the asks as drafts, sends nothing to pros, and emails both founder addresses the summary", async () => {
    const { clock, outbox, deps } = setup("10:00");
    const a = await pro(1, [30000, 55000], { phone: `+1555${String(Date.now()).slice(-7)}`, contactChannel: "sms" });
    const b = await pro(2, [45000]);
    const bookingId = await booking(clock);

    await startQuoteRound(deps, bookingId);
    const rows = mine(await db.select().from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId)));
    expect(rows.map((r) => [r.vendorId, r.state]).sort()).toEqual([[a, "DRAFT"], [b, "DRAFT"]].sort());
    expect(rows.find((r) => r.vendorId === a)!.offerSizes!.map((s) => [s.key, s.cents])).toEqual([["backdrop_cents", 30000], ["full_cents", 55000]]);

    // Nothing reached a pro: no alert, and the pro can't open a draft.
    expect(outbox.items.filter((m) => m.template === "quote_request")).toEqual([]);
    expect(await proQuote(deps, a, rows.find((r) => r.vendorId === a)!.id)).toBeNull();

    const mails = outbox.items.filter((m) => m.template === "job_asks_review");
    expect(mails.map((m) => m.to).sort()).toEqual(["mastipopadmin@example.com", "second-founder@example.com"]);
    const body = mails[0].body;
    expect(mails[0].subject).toMatch(/^Approve job asks for #\S+: Sat, May 8, afternoon in San Ramon$/);
    expect(body).toContain("Nothing goes to pros until you send them.");
    expect(body).toContain("Mia sends them as planned at Tue, Mar 2, 10:00 pm");
    expect(body).toContain("Birthday, turning 5 · Sat, May 8, afternoon in San Ramon · 14 kids (ages 3-5) · theme: Jungle");
    expect(body).toContain("Matters most: Looking like their pictures, then best price");
    expect(body).toContain('Picture 1: "Love the green arch"');
    expect(body).toContain("Agreed price with the family: $600");
    expect(body).toMatch(/Gate Pro \S+ \(Standard\): backdrop and cake stand \$300 \(their "Setup 1"\), full set \$550 \(their "Setup 2"\)/);
    expect(body).toMatch(/The ask, e\.g\. to .*: "New decor job for \$\d+ on Sat, May 8, afternoon in San Ramon\. Are you available\?"/);
    expect(body).not.toContain("Arjun");

    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(bk.asksAutoSendAt).toEqual(localDateTime("2027-03-02", "22:00"));
    expect((await jobsFor(bookingId, ASKS_AUTO_SEND_JOB)).map((j) => j.runAt)).toEqual([localDateTime("2027-03-02", "22:00")]);
    expect((await jobsFor(bookingId, ASKS_REMINDER_JOB)).map((j) => j.runAt)).toEqual([localDateTime("2027-03-02", "12:00")]);

    // A second start asks nobody new and sends no second email.
    await startQuoteRound(deps, bookingId);
    expect(outbox.items.filter((m) => m.template === "job_asks_review")).toHaveLength(2);
  });

  it("the founder changes a price, removes and adds a pro, adds a note, then sends once", async () => {
    const { clock, outbox, deps } = setup("10:00");
    const a = await pro(3, [30000, 55000], { phone: `+1555${String(Date.now() + 1).slice(-7)}`, contactChannel: "whatsapp" });
    const b = await pro(4, [45000]);
    const bookingId = await booking(clock);
    await startQuoteRound(deps, bookingId);
    const reqOf = async (v: string) => (await db.select().from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.vendorId, v))))[0];
    const ra = await reqOf(a);
    const actor = "founder@example.com";

    // Prices: never above the family's $600, a reason when it's not their list price, back to list clears it.
    expect(await setAskPrice(deps, { requestId: ra.id, key: "full_cents", cents: 65000, note: "rush", actor })).toEqual({ ok: false, reason: expect.stringContaining("above the $600 the family agreed to") });
    expect(await setAskPrice(deps, { requestId: ra.id, key: "full_cents", cents: 50000, note: "", actor })).toEqual({ ok: false, reason: "This differs from their list price ($550). Please add a short reason." });
    expect(await setAskPrice(deps, { requestId: ra.id, key: "full_cents", cents: 0, note: "x", actor })).toEqual({ ok: false, reason: "Please enter a price above $0." });
    expect(await setAskPrice(deps, { requestId: ra.id, key: "full_cents", cents: 50000, note: "Repeat client discount", actor })).toEqual({ ok: true });
    let full = (await reqOf(a)).offerSizes!.find((s) => s.key === "full_cents")!;
    expect(full).toMatchObject({ cents: 50000, listCents: 55000, note: "Repeat client discount", setup: "Setup 2" });
    expect(await setAskPrice(deps, { requestId: ra.id, key: "full_cents", cents: 58000, note: "Asked for extra balloons", actor })).toEqual({ ok: true });
    full = (await reqOf(a)).offerSizes!.find((s) => s.key === "full_cents")!;
    expect(full).toMatchObject({ cents: 58000, listCents: 55000 });
    const audits = await db.select().from(opsAudit).where(and(eq(opsAudit.entityId, ra.id), eq(opsAudit.action, "job_ask_price")));
    expect(audits).toHaveLength(2);

    // Remove one pro; add a pro who joined after Mia planned.
    expect(await removeAsk(deps, { requestId: (await reqOf(b)).id, note: "Slow to reply lately", actor })).toEqual({ ok: true });
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, (await reqOf(b)).id), eq(transitions.toState, "CANCELLED")));
    expect(t).toMatchObject({ fromState: "DRAFT", actor: "founder", reason: "removed by the founder: Slow to reply lately" });
    const c = await pro(5, [40000]);
    expect(await addAsk(deps, { bookingId, area: "decor", vendorId: b, actor })).toEqual({ ok: false, reason: expect.stringContaining("can't be asked") });
    expect(await addAsk(deps, { bookingId, area: "decor", vendorId: c, actor })).toEqual({ ok: true });
    expect((await reqOf(c)).offerSizes).toEqual([{ key: "full_cents", cents: 40000, pkgId: expect.any(String), setup: "Setup 1", by: "rule" }]);

    expect(await setAskNote(deps, { bookingId, area: "decor", note: "The family loves greenery, please bring extra vines.", actor })).toEqual({ ok: true });
    const plan = await askPlan(deps, bookingId);
    expect(plan.waiting).toBe(true);
    expect(plan.areas[0].note).toBe("The family loves greenery, please bring extra vines.");
    expect(plan.areas[0].removed.map((x) => x.vendorId)).toContain(b);

    // Send: drafts go out once, with the note in the email and the app; the WhatsApp alert keeps its wording.
    clock.advanceMinutes(30);
    expect(await sendAsks(deps, bookingId, actor)).toMatchObject({ ok: true });
    expect(await sendAsks(deps, bookingId, actor)).toEqual({ ok: false, reason: "These asks have already gone out." });
    const after = await reqOf(a);
    expect(after.state).toBe("SENT");
    expect(after.sentAt).toEqual(clock.now());
    expect((await reqOf(b)).state).toBe("CANCELLED");
    expect((await reqOf(c)).state).toBe("SENT");
    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(bk.asksSentBy).toBe(`founder:${actor}`);
    const alerts = outbox.items.filter((m) => m.template === "quote_request");
    const toA = alerts.filter((m) => m.to.startsWith("gate-") || m.channel === "whatsapp").filter((m) => m.body.includes("$580"));
    expect(toA.map((m) => m.channel).sort()).toEqual(["email", "whatsapp"]);
    expect(toA.find((m) => m.channel === "email")!.body).toContain("A note from MastiPop: The family loves greenery, please bring extra vines.");
    expect(toA.find((m) => m.channel === "whatsapp")!.body).not.toContain("A note from MastiPop");
    expect((await proQuote(deps, a, after.id))!.note).toBe("The family loves greenery, please bring extra vines.");
    expect((await proQuote(deps, a, after.id))!.offer[0]).toMatchObject({ key: "full_cents", cents: 58000 });

    // After sending, nothing more can change, and the timers do nothing.
    expect((await setAskPrice(deps, { requestId: after.id, key: "full_cents", cents: 40000, note: "x y z", actor })).ok).toBe(false);
    const before = outbox.items.length;
    await asksReminderHandler(deps)({ entityId: bookingId, payload: { n: 1 } } as never);
    await asksAutoSendHandler(deps)({ entityId: bookingId } as never);
    expect(outbox.items.length).toBe(before);
  });
});

describe("no answer from the founder", () => {
  it("reminds at 2 h, then every 4 h, and Mia sends the asks as planned at 12 h", async () => {
    const { clock, outbox, deps } = setup("10:00");
    const a = await pro(6, [45000]);
    const bookingId = await booking(clock);
    await startQuoteRound(deps, bookingId);
    const fire = async (kind: string) => {
      const [j] = await jobsFor(bookingId, kind);
      expect(j).toBeDefined();
      clock.set(j.runAt);
      await db.update(scheduledJobs).set({ state: "done" }).where(eq(scheduledJobs.id, j.id));
      await (kind === ASKS_REMINDER_JOB ? asksReminderHandler(deps) : asksAutoSendHandler(deps))(j);
      return j.runAt;
    };
    expect(await fire(ASKS_REMINDER_JOB)).toEqual(localDateTime("2027-03-02", "12:00"));
    expect(await fire(ASKS_REMINDER_JOB)).toEqual(localDateTime("2027-03-02", "16:00"));
    expect(await fire(ASKS_REMINDER_JOB)).toEqual(localDateTime("2027-03-02", "20:00"));
    // The next would be at midnight, after the auto-send: none.
    expect(await jobsFor(bookingId, ASKS_REMINDER_JOB)).toEqual([]);
    const reminders = outbox.items.filter((m) => m.template === "job_asks_reminder");
    expect(reminders.map((m) => (m.subject ?? "").replace(/#\S+/, "#X"))).toEqual(
      [1, 1, 2, 2, 3, 3].map((n) => `Reminder ${n}: job asks for #X are waiting (Mia sends them at Tue, Mar 2, 10:00 pm)`),
    );
    expect(outbox.items.filter((m) => m.template === "quote_request")).toEqual([]);

    expect(await fire(ASKS_AUTO_SEND_JOB)).toEqual(localDateTime("2027-03-02", "22:00"));
    const [r] = await db.select().from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.vendorId, a)));
    expect(r.state).toBe("SENT");
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, r.id), eq(transitions.toState, "SENT")));
    expect(t).toMatchObject({ fromState: "DRAFT", actor: "system", reason: "no answer from the founder in 12 hours" });
    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(bk.asksSentBy).toBe("auto");
    const done = outbox.items.filter((m) => m.template === "job_asks_auto_sent");
    expect(done.map((m) => m.to).sort()).toEqual(["mastipopadmin@example.com", "second-founder@example.com"]);
    expect(done[0].body).toContain("so Mia sent them as planned");
  });

  it("an auto-send that would land in the night waits for 8 am, and reminders skip the night", async () => {
    const { clock, deps } = setup("20:00");
    await pro(7, [45000]);
    const bookingId = await booking(clock);
    await startQuoteRound(deps, bookingId);
    const [bk] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(bk.asksAutoSendAt).toEqual(localDateTime("2027-03-03", "08:00"));
    // First reminder due 22:00; the next would be 02:00 (quiet), moved to 08:00, which is the auto-send: none.
    expect((await jobsFor(bookingId, ASKS_REMINDER_JOB)).map((j) => j.runAt)).toEqual([localDateTime("2027-03-02", "22:00")]);
  });

  it("a party that left review before the auto-send: nobody is asked", async () => {
    const { clock, outbox, deps } = setup("10:00");
    const a = await pro(8, [45000]);
    const bookingId = await booking(clock);
    await startQuoteRound(deps, bookingId);
    await db.update(bookings).set({ state: "PACKAGE_SHOWN" }).where(eq(bookings.id, bookingId));
    await asksAutoSendHandler(deps)({ entityId: bookingId } as never);
    const [r] = await db.select().from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.vendorId, a)));
    expect(r.state).toBe("CANCELLED");
    expect(outbox.items.filter((m) => m.template === "quote_request")).toEqual([]);
  });

  it("with founder_approves_asks off, asks go straight out as before", async () => {
    const { clock, outbox, deps } = setup("10:00");
    const a = await pro(9, [45000]);
    const bookingId = await booking(clock);
    await startQuoteRound({ ...deps, config: { ...on, quotes: { ...on.quotes, founder_approves_asks: false } } }, bookingId);
    const [r] = await db.select().from(quoteRequests).where(and(eq(quoteRequests.bookingId, bookingId), eq(quoteRequests.vendorId, a)));
    expect(r.state).toBe("SENT");
    expect(outbox.items.filter((m) => m.template === "job_asks_review")).toEqual([]);
  });
});
