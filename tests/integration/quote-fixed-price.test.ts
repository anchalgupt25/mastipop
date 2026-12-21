// Flow 10, fixed-price ask (decisions 2026-12-20) on the database: a pro with no close setup isn't asked,
// fewer than 3 asked emails the founder, large changes close the request and are never used, "No, it
// doesn't work" declines, an unconfirmed answer expires, and a confirmed pro is released after 48 hours
// unless the family held with them.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { config as baseConfig } from "@/config";
import { bookings, inspirationPhotos, quoteRequests, scheduledJobs, transitions, vendorPackages, vendors, vendorServices } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { FakeModelProvider, MemoryModelLog } from "@/mia";
import { ScriptedQuoteMia } from "@/mia/quote/scripted";
import { buildPackage } from "@/package/build";
import { latestSnapshot, saveSnapshot } from "@/package/store";
import { confirmQuote, proQuote, quoteExpireHandler, quoteReleaseHandler, startQuoteRound, submitQuote } from "@/server/quotes";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

// Asks that go straight out; waiting for the founder first is tested in quote-approval.test.ts.
const config = { ...baseConfig, quotes: { ...baseConfig.quotes, founder_approves_asks: false } };

const { db, close } = testDb();
const pros: string[] = [];
const bookingIds: string[] = [];
afterAll(async () => {
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  const ids = bookingIds.length ? (await db.select({ id: quoteRequests.id }).from(quoteRequests).where(inArray(quoteRequests.bookingId, bookingIds))).map((r) => r.id) : [];
  if (ids.length) await db.update(scheduledJobs).set({ state: "cancelled" }).where(and(inArray(scheduledJobs.entityId, ids), eq(scheduledJobs.state, "pending")));
  await close();
});
beforeAll(() => {
  process.env.OPS_ALERT_EMAILS = "alerts@example.com";
});

const clock = new FakeClock(localDateTime("2027-03-02", "10:00"));
const outbox = new MemoryOutbox();
const send = createSenders({ mode: "log", outbox });
const sent = (template: string) => outbox.items.filter((m) => m.template === template);
const THEME = "Fixedprice garden";

async function pro(n: number, extra: Partial<typeof vendors.$inferInsert> = {}) {
  const tag = `${Date.now()}-${n}-${Math.random().toString(36).slice(2, 6)}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: `Fixed Pro${n}`, businessName: `Fixed Pro ${tag}`, displayName: "Fixed Pro", onboardingState: "ACTIVE", city: "Redwood City", categories: ["decor"], serviceArea: { cities: ["Redwood City"] }, email: `fixed-${tag}@example.com`, emailVerifiedAt: clock.now(), ...extra })
    .returning({ id: vendors.id });
  const [s] = await db.insert(vendorServices).values({ vendorId: v.id, category: "decor", level: "standard", tags: ["style:fixedprice"] }).returning({ id: vendorServices.id });
  await db.insert(vendorPackages).values({ serviceId: s.id, name: "Garland setup", priceRule: "flat", baseCents: 40000, publicPriceCents: 40000, confirmedAt: clock.now() });
  pros.push(v.id);
  return v.id;
}

async function booking() {
  const [b] = await db.insert(bookings).values({ state: "PACKAGE_REVIEW", zip: "94061", partyDate: "2027-05-08", timeOfDay: "afternoon", reviewDueAt: new Date(clock.now().getTime() + 48 * 3_600_000) }).returning({ id: bookings.id });
  bookingIds.push(b.id);
  const [p] = await db.insert(inspirationPhotos).values({ bookingId: b.id, area: "decor", storagePath: `inspiration/${b.id}/p`, contentType: "image/png", sha256: `fp-${b.id}` }).returning({ id: inspirationPhotos.id });
  const brief: Brief = {
    zip: "94061",
    occasion: "birthday",
    date: "2027-05-08",
    time_of_day: "afternoon",
    kids: 12,
    adults: 15,
    theme: THEME,
    priorities: { decor: { wish: "must_have", rating: 5 } },
    inspiration_decor: { photos: [{ id: p.id, note: "Green garland" }], fidelity: "close" },
    top_priority: { first: "likeness" },
    budget_firm: false,
  };
  await db.update(bookings).set({ brief: brief as Record<string, unknown> }).where(eq(bookings.id, b.id));
  return { bookingId: b.id, photo: p.id, brief };
}

describe("who is asked, and large changes", () => {
  it("a pro with no close setup isn't asked; fewer than 3 emails the founder; large changes are thanked and never used", async () => {
    const x = await pro(1);
    const y = await pro(2);
    const { bookingId, photo } = await booking();
    // Mia sees the pros in rank order as p1, p2 (same fit, style and level: by id).
    const [first] = [x, y].sort();
    const model = {
      provider: new FakeModelProvider({
        "quote.match": [
          { text: JSON.stringify({ pros: [{ pro: "p1", full: "s1", backdrop: null }, { pro: "p2", full: null, backdrop: null }] }) },
          { text: JSON.stringify({ pros: [{ pro: "p1", full: null, backdrop: null }] }) },
        ],
        "quote.changes": { text: JSON.stringify({ size: "large", family_words: "A different layout." }) },
      }),
      log: new MemoryModelLog(),
    };
    const deps = { db, clock, config, send, includeSample: false, model };
    expect(await startQuoteRound(deps, bookingId)).toEqual({ decor: 1 });
    const mine = await db.select().from(quoteRequests).where(eq(quoteRequests.bookingId, bookingId));
    expect(mine.map((r) => r.vendorId)).toEqual([first]);
    expect(mine[0].offerSizes).toEqual([{ key: "full_cents", cents: 40000, pkgId: expect.any(String), setup: "Garland setup", by: "mia" }]);
    expect(sent("quote_no_pro")).toHaveLength(1);
    expect(sent("quote_no_pro")[0].subject).toMatch(/^Only 1 decor pro asked for #\S+$/);
    expect(sent("quote_no_pro")[0].body).toContain("(we aim for 3)");

    const r = mine[0];
    expect(await submitQuote(deps, first, { requestId: r.id, version: r.version, items: [{ photo_id: photo, answer: "with_changes", changes: "A totally different arch shape" }] })).toEqual({ ok: true });
    const [after] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, r.id));
    expect(after.state).toBe("DECLINED");
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, r.id), eq(transitions.toState, "DECLINED")));
    expect(t).toMatchObject({ actor: "system", reason: "changes too large for this family" });
    const view = await proQuote(deps, first, r.id);
    expect(view!.answered[0]).toMatchObject({ changeSize: "large", closeness: "different" });
    // Nothing to confirm, and nothing goes in the package.
    expect((await confirmQuote(deps, first, { requestId: r.id, version: after.version, works: true })).ok).toBe(false);
    expect((await latestSnapshot(db, bookingId))?.lines.find((l) => l.area === "decor")).toBeUndefined();
  });

  it("Mia unreachable while sorting changes: nothing is saved and the pro can send again", async () => {
    const z = await pro(3);
    const { bookingId, photo } = await booking();
    const [r] = await db.insert(quoteRequests).values({ bookingId, area: "decor", vendorId: z, sentAt: clock.now(), replyBy: new Date(clock.now().getTime() + 86_400_000), offerSizes: [{ key: "full_cents", cents: 40000, pkgId: "00000000-0000-4000-8000-000000000003", setup: "Garland setup", by: "mia" }] }).returning();
    const down = { db, clock, config, send, model: { provider: new FakeModelProvider({ "quote.changes": new Error("overloaded") }), log: new MemoryModelLog() } };
    expect(await submitQuote(down, z, { requestId: r.id, version: r.version, items: [{ photo_id: photo, answer: "with_changes", changes: "Pastel balloons" }] })).toEqual({ ok: false, reason: "That didn't go through. Please try again in a minute." });
    const [still] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, r.id));
    expect(still).toMatchObject({ state: "SENT", version: r.version });
  });
});

describe("how the job alert is sent", () => {
  it("by WhatsApp or text message, as the pro chose at sign-up, plus email", async () => {
    const digits = () => String(Math.floor(Math.random() * 9_000_000) + 1_000_000);
    const wa = `+1555${digits()}`;
    const txt = `+1555${digits()}`;
    await pro(4, { phone: wa, contactChannel: "whatsapp" });
    await pro(5, { phone: txt, contactChannel: "sms" });
    const { bookingId } = await booking();
    const deps = { db, clock, config, send, includeSample: false, model: { provider: new ScriptedQuoteMia(), log: new MemoryModelLog() } };
    await startQuoteRound(deps, bookingId);
    const to = (phone: string) => outbox.items.filter((m) => m.to === phone && m.template === "quote_request");
    expect(to(wa).map((m) => m.channel)).toEqual(["whatsapp"]);
    expect(to(txt).map((m) => m.channel)).toEqual(["sms"]);
    expect(to(wa)[0].body).toContain("Are you available?");
  });
});

describe("confirming, and the 48 hours", () => {
  const deps = { db, clock, config, send, includeSample: false, model: { provider: new ScriptedQuoteMia(), log: new MemoryModelLog() } };
  const offer = [{ key: "full_cents" as const, cents: 40000, pkgId: "00000000-0000-4000-8000-000000000004", setup: "Garland setup", by: "mia" as const }];
  let bookingId = "";
  let photo = "";
  const req: Record<string, { id: string; vendorId: string; version: number }> = {};

  it("answers wait for the tap: 'No, it doesn't work' declines; an unconfirmed answer expires", async () => {
    const b = await booking();
    bookingId = b.bookingId;
    photo = b.photo;
    await saveSnapshot(db, bookingId, (() => {
      const built = buildPackage(b.brief, [], { today: "2027-03-02", config });
      if (built.status !== "ok") throw new Error(built.status);
      return built;
    })(), 1);
    for (const k of ["held", "free", "no", "late"]) {
      const v = await pro(10 + Object.keys(req).length);
      const [r] = await db.insert(quoteRequests).values({ bookingId, area: "decor", vendorId: v, sentAt: clock.now(), replyBy: new Date(clock.now().getTime() + 86_400_000), offerSizes: offer }).returning();
      expect(await submitQuote(deps, v, { requestId: r.id, version: r.version, items: [{ photo_id: photo, answer: "as_is" }] })).toEqual({ ok: true });
      req[k] = { id: r.id, vendorId: v, version: r.version + 1 };
    }
    expect(await confirmQuote(deps, req.no.vendorId, { requestId: req.no.id, version: req.no.version, works: false })).toEqual({ ok: true });
    const [no] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, req.no.id));
    expect(no.state).toBe("DECLINED");
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, req.no.id), eq(transitions.toState, "DECLINED")));
    expect(t.actor).toBe("vendor");

    await quoteExpireHandler(deps)({ id: "x", kind: "quote_expire", entity: "quote_request", entityId: req.late.id } as never);
    const [late] = await db.select().from(quoteRequests).where(eq(quoteRequests.id, req.late.id));
    expect(late.state).toBe("EXPIRED");
  });

  it("48 hours after confirming: released unless the family held with that pro", async () => {
    expect(await confirmQuote(deps, req.held.vendorId, { requestId: req.held.id, version: req.held.version, works: true })).toEqual({ ok: true });
    expect((await latestSnapshot(db, bookingId))!.lines.find((l) => l.area === "decor")?.quote?.requestId).toBe(req.held.id);
    // The family holds their date with the first pro's answer on the package; another pro confirms after.
    await db.update(bookings).set({ state: "HELD" }).where(eq(bookings.id, bookingId));
    expect(await confirmQuote(deps, req.free.vendorId, { requestId: req.free.id, version: req.free.version, works: true })).toEqual({ ok: true });
    expect((await latestSnapshot(db, bookingId))!.lines.find((l) => l.area === "decor")?.quote?.requestId).toBe(req.held.id);
    clock.advanceHours(48);
    const release = quoteReleaseHandler(deps);
    for (const k of ["held", "free"]) await release({ id: "x", kind: "quote_release", entity: "quote_request", entityId: req[k].id } as never);
    const rows = await db.select().from(quoteRequests).where(inArray(quoteRequests.id, [req.held.id, req.free.id]));
    expect(rows.find((r) => r.id === req.held.id)).toMatchObject({ state: "CONFIRMED", releasedAt: null });
    expect(rows.find((r) => r.id === req.free.id)).toMatchObject({ state: "RELEASED", releasedAt: clock.now() });
    const msgs = sent("quote_released");
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toContain("The decor job on Sat, May 8, afternoon didn't go ahead, so you're free that day.");
    // Safe to run twice.
    await release({ id: "x", kind: "quote_release", entity: "quote_request", entityId: req.free.id } as never);
    expect(sent("quote_released")).toHaveLength(1);
  });
});
