// Flow 10 parts 3 and 4 on the database: pros' answers become the decor line by what matters most,
// a price above public stays out until the founder OKs it, the founder can use another quote (and then
// code leaves that line alone), and the family must pick a decor size before holding the date.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createSenders, MemoryOutbox } from "@/adapters";
import { config } from "@/config";
import { bookings, inspirationPhotos, packageDecisions, quoteRequests, scheduledJobs, vendorPackages, vendors, vendorServices } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { buildPackage } from "@/package/build";
import { latestSnapshot, saveSnapshot } from "@/package/store";
import { holdDate } from "@/server/booking";
import { pickSize, toggleAddOn } from "@/server/package";
import { approveForHost, reviewView } from "@/server/package-review";
import { applyQuotePick, chooseQuoteForLine } from "@/server/quote-pick";
import { okQuotePrice, submitQuote } from "@/server/quotes";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const pros: string[] = [];
let bookingId = "";
afterAll(async () => {
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  if (bookingId) await db.update(scheduledJobs).set({ state: "cancelled" }).where(and(eq(scheduledJobs.entityId, bookingId), eq(scheduledJobs.state, "pending")));
  await close();
});

const clock = new FakeClock(localDateTime("2027-03-02", "10:00"));
const deps = { db, clock, config, send: createSenders({ mode: "log", outbox: new MemoryOutbox() }), includeSample: false };

async function pro(level: "premium" | "standard", publicCents: number) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: "Pick Pro", businessName: `Pick Pro ${tag}`, displayName: "Pick Pro", onboardingState: "ACTIVE", city: "Redwood City", categories: ["decor"], serviceArea: { cities: ["Redwood City"] } })
    .returning({ id: vendors.id });
  const [s] = await db.insert(vendorServices).values({ vendorId: v.id, category: "decor", level }).returning({ id: vendorServices.id });
  await db.insert(vendorPackages).values({ serviceId: s.id, name: "Backdrop", priceRule: "flat", baseCents: publicCents, publicPriceCents: publicCents, confirmedAt: clock.now() });
  pros.push(v.id);
  return v.id;
}

async function ask(vendorId: string) {
  const [r] = await db.insert(quoteRequests).values({ bookingId, area: "decor", vendorId, sentAt: clock.now(), replyBy: new Date(clock.now().getTime() + 86_400_000) }).returning({ id: quoteRequests.id, version: quoteRequests.version });
  return r;
}

const decorLine = async () => (await latestSnapshot(db, bookingId))!.lines.find((l) => l.area === "decor");

describe("quotes into the package (flow 10 parts 3 and 4)", () => {
  let photo = "";
  let a = { id: "", version: 0 };
  let b = { id: "", version: 0 };
  let proA = "";
  let proB = "";

  it("the first answer becomes the decor line, as Mia's pick, with two sizes and neither picked", async () => {
    proA = await pro("standard", 60000);
    proB = await pro("premium", 60000);
    const [bk] = await db.insert(bookings).values({ state: "PACKAGE_REVIEW", zip: "94061", partyDate: "2027-05-08", timeOfDay: "afternoon" }).returning({ id: bookings.id, version: bookings.version });
    bookingId = bk.id;
    const [p] = await db.insert(inspirationPhotos).values({ bookingId, area: "decor", storagePath: `inspiration/${bookingId}/p`, contentType: "image/png", sha256: `qp-${bookingId}` }).returning({ id: inspirationPhotos.id });
    photo = p.id;
    const brief: Brief = {
      zip: "94061",
      occasion: "birthday",
      date: "2027-05-08",
      kids: 12,
      adults: 15,
      priorities: { decor: { wish: "must_have", rating: 5 } },
      inspiration_decor: { photos: [{ id: photo }], fidelity: "close" },
      top_priority: { first: "likeness" },
      budget_firm: false,
    };
    await db.update(bookings).set({ brief: brief as Record<string, unknown> }).where(eq(bookings.id, bookingId));
    const built = buildPackage(brief, [], { today: "2027-03-02", config });
    if (built.status !== "ok") throw new Error(built.status);
    await saveSnapshot(db, bookingId, built, 1);

    a = await ask(proA);
    b = await ask(proB);
    expect(await submitQuote(deps, proA, { requestId: a.id, version: a.version, items: [{ photo_id: photo, answer: "with_changes", changes: "Pastel, not gold", closeness: "close", backdrop_cents: 30000, full_cents: 55000 }] })).toEqual({ ok: true });
    const line = await decorLine();
    expect(line).toMatchObject({ vendorId: proA, size: null, hostLineCents: 30000, quote: { requestId: a.id, photoId: photo, closeness: "close" } });
    expect(line!.sizes!.map((s) => [s.key, s.hostLineCents, s.ourPick])).toEqual([
      ["backdrop_cents", 30000, false],
      ["full_cents", 55000, true],
    ]);
    const [d] = await db.select().from(packageDecisions).where(eq(packageDecisions.bookingId, bookingId));
    expect(d).toMatchObject({ actor: "mia", action: "assign", area: "decor", note: "The closest to their pictures" });
  });

  it("a closer quote above the pro's public price waits for the founder's OK, then becomes the pick", async () => {
    expect(await submitQuote(deps, proB, { requestId: b.id, version: b.version, items: [{ photo_id: photo, answer: "as_is", closeness: "same", backdrop_cents: 40000, full_cents: 70000 }] })).toEqual({ ok: true });
    expect((await decorLine())?.vendorId).toBe(proA);
    let view = await reviewView(deps, bookingId);
    expect(view!.quotePicks.decor).toMatchObject({ requestId: a.id });
    await okQuotePrice(deps, { requestId: b.id, actor: "ops@example.com" });
    expect(await applyQuotePick(deps, bookingId, "decor")).toBe(true);
    expect(await decorLine()).toMatchObject({ vendorId: proB, quote: { requestId: b.id, closeness: "same" }, includes: "Made as in your picture." });
    view = await reviewView(deps, bookingId);
    expect(view!.quotePicks.decor).toMatchObject({ requestId: b.id, reason: "The closest to their pictures" });
    expect(view!.inPackage.decor).toEqual({ requestId: b.id, photoId: photo, size: null });
  });

  it("the founder can use another quote; after that, code leaves the line alone", async () => {
    const snap = await latestSnapshot(db, bookingId);
    expect(await chooseQuoteForLine(deps, { bookingId, requestId: a.id, photoId: photo, expectedVersion: snap!.version - 1, actor: "ops@example.com" })).toMatchObject({ ok: false });
    expect(await chooseQuoteForLine(deps, { bookingId, requestId: a.id, photoId: photo, expectedVersion: snap!.version, actor: "ops@example.com" })).toEqual({ ok: true });
    expect((await decorLine())?.vendorId).toBe(proA);
    expect(await applyQuotePick(deps, bookingId, "decor")).toBe(false);
    expect((await decorLine())?.vendorId).toBe(proA);
  });

  it("the family must pick a decor size before holding the date", async () => {
    const snap = await latestSnapshot(db, bookingId);
    expect(await approveForHost(deps, { bookingId, expectedVersion: snap!.version, actor: "ops@example.com" })).toEqual({ ok: true });
    expect(await holdDate(deps, { bookingId, sessionId: "00000000-0000-4000-8000-000000000000" })).toEqual({ ok: false, reason: "Pick a size for your decor first." });
    const stale = await pickSize(deps, { bookingId, sessionId: "00000000-0000-4000-8000-000000000000", area: "decor", size: "full_cents", expectedVersion: snap!.version - 1 });
    expect(stale.ok).toBe(false);
    const r = await pickSize(deps, { bookingId, sessionId: "00000000-0000-4000-8000-000000000000", area: "decor", size: "full_cents", expectedVersion: snap!.version });
    expect(r.ok).toBe(true);
    expect(await decorLine()).toMatchObject({ size: "full_cents", hostLineCents: 55000 });
    expect((await latestSnapshot(db, bookingId))!.totalCents).toBe(55000);
    // No photographer near Redwood City in this test, so there's no add-on to switch on.
    const t = await toggleAddOn(deps, { bookingId, sessionId: "00000000-0000-4000-8000-000000000000", area: "photography", on: true, expectedVersion: snap!.version + 1 });
    expect(t).toMatchObject({ ok: false, reason: "That isn't available any more." });
    expect((await holdDate(deps, { bookingId, sessionId: "00000000-0000-4000-8000-000000000000" })).ok).toBe(true);
  });
});
