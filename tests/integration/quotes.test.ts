// Flow 10 part 2: pros quote on the family's pictures before the package (business-rules §1.4 rule 14).
// Principal model: every eligible pro whose typical price is within the family's agreed price is asked,
// each with a one-time link; they see only what they need; answers are checked by code; a price above
// their public prices waits for the founder; nobody new is asked while enough answers could still come
// in; a 2-hour reply, a follow-up at 2 hours and a close at 4, on a fake clock.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { redeemVendorLink } from "@/auth/vendor";
import { config } from "@/config";
import { bookings, inspirationPhotos, quoteRequests, scheduledJobs, transitions, vendorPackages, vendors, vendorServices } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { processDueJobs } from "@/jobs";
import { dueJobHandlers } from "@/server/jobs";
import { declineQuote, okQuotePrice, proCanSeePhoto, proQuote, quotesForBooking, startQuoteRound, submitQuote } from "@/server/quotes";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const pros: string[] = [];
let bookingId = "";
afterAll(async () => {
  // Leave nothing that could be picked by another test file's package.
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  if (bookingId) {
    const ids = (await db.select({ id: quoteRequests.id }).from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId))).map((r) => r.id);
    if (ids.length) await db.update(scheduledJobs).set({ state: "cancelled" }).where(and(inArray(scheduledJobs.entityId, ids), eq(scheduledJobs.state, "pending")));
  }
  await close();
});

beforeAll(() => {
  process.env.OPS_ALERT_EMAILS = "alerts@example.com";
});

// 10 am Pacific on a weekday; the party is two months out.
const clock = new FakeClock(localDateTime("2027-03-02", "10:00"));
const outbox = new MemoryOutbox();
const deps = { db, clock, config, send: createSenders({ mode: "log", outbox }), includeSample: false };
const THEME = "Quotetest pastel jungle";
const sent = (template: string) => outbox.items.filter((m) => m.template === template);

async function pro(n: number, cents = 30000) {
  const tag = `${Date.now()}-${n}-${Math.random().toString(36).slice(2, 6)}`;
  const [v] = await db
    .insert(vendors)
    .values({
      contactName: `Quote Pro${n}`,
      businessName: `Quote Pro ${n} ${tag}`,
      displayName: `Quote Pro ${n}`,
      onboardingState: "ACTIVE",
      city: "Redwood City",
      categories: ["decor"],
      serviceArea: { cities: ["Redwood City"] },
      email: `quote-pro-${tag}@example.com`,
      emailVerifiedAt: clock.now(),
    })
    .returning({ id: vendors.id });
  const [s] = await db
    .insert(vendorServices)
    .values({ vendorId: v.id, category: "decor", level: "premium", tags: ["style:quotetest"], leadTimeDays: 7 })
    .returning({ id: vendorServices.id });
  await db.insert(vendorPackages).values({ serviceId: s.id, name: "Backdrop", priceRule: "flat", baseCents: cents, publicPriceCents: cents + 20000, confirmedAt: clock.now() });
  pros.push(v.id);
  return v.id;
}

describe("the quote round", () => {
  let photos: string[] = [];
  let requests: { id: string; vendorId: string; version: number }[] = [];

  it("asks every eligible pro within the agreed price, each with a one-time link and nothing private", async () => {
    for (let i = 0; i < 4; i++) await pro(i);
    const pricey = await pro(9, 90000);
    const [b] = await db.insert(bookings).values({ state: "PACKAGE_REVIEW", zip: "94061", partyDate: "2027-05-08", timeOfDay: "afternoon", reviewDueAt: new Date(clock.now().getTime() + 48 * 3_600_000) }).returning({ id: bookings.id });
    bookingId = b.id;
    photos = [];
    for (const i of [1, 2]) {
      const [p] = await db.insert(inspirationPhotos).values({ bookingId, area: "decor", storagePath: `inspiration/${bookingId}/p${i}`, contentType: "image/png", sha256: `qt-${i}-${bookingId}` }).returning({ id: inspirationPhotos.id });
      photos.push(p.id);
    }
    const brief: Brief = {
      zip: "94061",
      occasion: "birthday",
      date: "2027-05-08",
      time_of_day: "afternoon",
      kids: 14,
      adults: 20,
      theme: THEME,
      child: { names: ["Testchild"], age_turning: 5 },
      priorities: { decor: { wish: "must_have", rating: 5 } },
      inspiration_decor: { photos: [{ id: photos[0], note: "The pastel arch" }, { id: photos[1] }], fidelity: "close" },
      estimate_decor: { answer: "high", estimate_cents: 90000, middle_cents: 30000, agreed_cents: 50000 },
      existing_quotes: { has: true, quotes: [{ area: "decor", cents: 77700, includes: "secret other quote" }] },
      budget_firm: true,
      budget_cents: 123400,
      top_priority: { first: "likeness" },
    };
    await db.update(bookings).set({ brief: brief as Record<string, unknown> }).where(eq(bookings.id, bookingId));

    expect(await startQuoteRound(deps, bookingId)).toEqual({ decor: 4 });
    expect(await startQuoteRound(deps, bookingId)).toEqual({ decor: 0 }); // safe to call twice
    requests = await db.select({ id: quoteRequests.id, vendorId: quoteRequests.vendorId, version: quoteRequests.version }).from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId));
    expect(requests).toHaveLength(4);
    expect(requests.every((r) => pros.includes(r.vendorId))).toBe(true);
    // Above what the family agreed to: not asked.
    expect(requests.some((r) => r.vendorId === pricey)).toBe(false);

    const asks = sent("quote_request");
    expect(asks).toHaveLength(4);
    for (const m of asks) {
      expect(m.body).toMatch(/\/pro\/r\/[A-Za-z0-9_-]+/);
      expect(m.body).toMatch(/2 pictures/);
      expect(m.body).not.toMatch(/1,?234|777|secret|Testchild|\$/);
    }
    // The link signs the pro in and opens that request.
    const token = asks[0].body.match(/\/pro\/r\/([A-Za-z0-9_-]+)/)![1];
    const link = await redeemVendorLink(deps, token);
    expect(link).toMatchObject({ status: "ok", redirectTo: expect.stringMatching(/^\/pro\/quote\/[0-9a-f-]{36}$/) });
    expect(await redeemVendorLink(deps, token)).toMatchObject({ status: "used", redirectTo: expect.stringMatching(/^\/pro\/quote\//) });
  });

  it("the pro sees the party and pictures, never the budget, other quotes, the child's name or contact", async () => {
    const [a] = requests;
    const view = await proQuote(deps, a.vendorId, a.id);
    expect(view).toMatchObject({ area: "decor", state: "SENT", fidelity: "Small changes are OK if they look good in the design.", photos: [{ id: photos[0], note: "The pastel arch" }, { id: photos[1], note: null }] });
    expect(view!.party).toMatchObject({ occasion: "Birthday, turning 5", city: "Redwood City", kids: 14, theme: THEME });
    expect(JSON.stringify(view)).not.toMatch(/123400|77700|secret|Testchild|@/);
    const other = requests[1];
    expect(await proQuote(deps, other.vendorId, a.id)).toBeNull();
    expect(await proCanSeePhoto(db, a.vendorId, a.id, photos[0])).not.toBeNull();
    expect(await proCanSeePhoto(db, other.vendorId, a.id, photos[0])).toBeNull();
    const notAsked = pros.find((p) => !requests.some((r) => r.vendorId === p))!; // the pricey one
    expect(await proQuote(deps, notAsked, a.id)).toBeNull();
  });

  it("a checked quote; a price above their public prices waits for the founder", async () => {
    const [a] = requests;
    expect(await submitQuote(deps, a.vendorId, { requestId: a.id, version: a.version, items: [{ photo_id: photos[0], answer: "as_is", full_cents: 40000 }] })).toMatchObject({ ok: false, reason: "Please answer for every picture." });
    expect(
      await submitQuote(deps, a.vendorId, {
        requestId: a.id,
        version: a.version,
        items: [
          { photo_id: photos[0], answer: "with_changes", changes: "Pastel balloons instead of gold", backdrop_cents: 30000, full_cents: 60000 },
          { photo_id: photos[1], answer: "not_this" },
        ],
      }),
    ).toEqual({ ok: true });
    const [r] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, a.id));
    expect(r).toMatchObject({ state: "ANSWERED", needsFounderOk: true, freeThatDay: true });
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, a.id), eq(transitions.toState, "ANSWERED")));
    expect(t.actor).toBe("vendor");
    expect(sent("quote_price_check").map((m) => m.to)).toEqual(["alerts@example.com"]);
    // Answering twice is turned away.
    expect((await submitQuote(deps, a.vendorId, { requestId: a.id, version: r.version, items: [] })).ok).toBe(false);
    expect(await okQuotePrice(deps, { requestId: a.id, actor: "ops@example.com" })).toEqual({ ok: true });
    const [q] = (await quotesForBooking(db, config, bookingId)).filter((x) => x.id === a.id);
    expect(q).toMatchObject({ level: "premium", needsFounderOk: true, founderOkText: expect.stringContaining("ops@example.com") });
    expect(q.items).toEqual([
      { photoId: photos[0], answer: "with_changes", changes: "Pastel balloons instead of gold", closeness: "close", backdropCents: 30000, fullCents: 60000, cakeCents: null },
      { photoId: photos[1], answer: "not_this", changes: null, closeness: null, backdropCents: null, fullCents: null, cakeCents: null },
    ]);
  });

  it("a pro who isn't free passes by tap; nobody new while enough answers could still come in", async () => {
    const b = requests[1];
    expect(await declineQuote(deps, b.vendorId, { requestId: b.id, version: b.version, reason: "busy" })).toEqual({ ok: true });
    const all = await db.select().from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId));
    expect(all.find((r) => r.id === b.id)).toMatchObject({ state: "DECLINED", freeThatDay: false });
    expect(all).toHaveLength(4);
    expect(sent("quote_request")).toHaveLength(4);
    expect(all.some((r) => r.vendorId === pros[4])).toBe(false);
  });

  it("a follow-up at 2 daytime hours, then no answer by 4 closes it", async () => {
    const run = () => processDueJobs(db, { clock, handlers: dueJobHandlers(deps) });
    const c = requests[2];
    clock.advanceHours(2);
    await run();
    expect(sent("quote_reminder").some((m) => m.body.includes("quick reminder"))).toBe(true);
    let [r0] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, c.id));
    expect(r0.state).toBe("SENT"); // still open until 4 daytime hours
    clock.advanceHours(2);
    await run();
    [r0] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, c.id));
    expect(r0.state).toBe("EXPIRED");
    const [r] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, c.id));
    expect(r.state).toBe("EXPIRED");
    // The answered one stays answered.
    const [a] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, requests[0].id));
    expect(a.state).toBe("ANSWERED");
  });
});
