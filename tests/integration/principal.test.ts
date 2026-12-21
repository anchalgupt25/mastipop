// Principal model on a real database: the estimate the family sees (flow 10 step 6h) and the past work
// photos shown on the package (part 4): only cleared photos, at most 6, never one not in their package.
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { config } from "@/config";
import { bookings, portfolioItems, vendorPackages, vendors, vendorServices } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { estimateFor } from "@/server/estimate";
import { pastWorkForBooking, pastWorkIds } from "@/server/past-work";
import { FakeClock, localDateTime } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
const pros: string[] = [];
afterAll(async () => {
  if (pros.length) await db.update(vendors).set({ removedAt: new Date() }).where(inArray(vendors.id, pros));
  await close();
});
const clock = new FakeClock(localDateTime("2027-03-02", "10:00"));

async function pro(cents: number) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: "Principal Pro", businessName: `Principal Pro ${tag}`, displayName: "Principal Pro", onboardingState: "ACTIVE", city: "Redwood City", categories: ["decor"], serviceArea: { cities: ["Redwood City"] }, email: `pp-${tag}@example.com`, emailVerifiedAt: clock.now() })
    .returning({ id: vendors.id });
  const [s] = await db.insert(vendorServices).values({ vendorId: v.id, category: "decor", level: "standard", tags: ["style:principaltest"], leadTimeDays: 7 }).returning({ id: vendorServices.id });
  await db.insert(vendorPackages).values({ serviceId: s.id, name: "Backdrop", priceRule: "flat", baseCents: cents, publicPriceCents: cents, confirmedAt: clock.now() });
  pros.push(v.id);
  return { vendorId: v.id, serviceId: s.id };
}

describe("principal model", () => {
  it("past work: only photos the founder cleared, best first, at most 6", async () => {
    const { vendorId, serviceId } = await pro(40000);
    const add = (over: Partial<typeof portfolioItems.$inferInsert>) =>
      db.insert(portfolioItems).values({ vendorId, serviceId, storagePath: `p/${Math.random()}`, contentType: "image/jpeg", sha256: `${Math.random()}`, confirmedOwnWorkAt: clock.now(), ...over }).returning({ id: portfolioItems.id });
    const [best] = await add({ qualityScore: 5 });
    for (let i = 0; i < 6; i++) await add({ qualityScore: 3 });
    const [removed] = await add({ qualityScore: 5, removedAt: clock.now() });
    const [waiting] = await add({ qualityScore: 5, needsCheckAt: clock.now() });
    const [unconfirmed] = await add({ qualityScore: 5, confirmedOwnWorkAt: null });
    const ids = await pastWorkIds(db, vendorId, "decor");
    expect(ids).toHaveLength(6);
    expect(ids[0]).toBe(best.id);
    expect(ids).not.toContain(removed.id);
    expect(ids).not.toContain(waiting.id);
    expect(ids).not.toContain(unconfirmed.id);
    expect(await pastWorkIds(db, vendorId, "cake")).toEqual([]);
    // A family with no package can't open any pro's photo.
    const [b] = await db.insert(bookings).values({ state: "INTAKE", zip: "94061" }).returning({ id: bookings.id });
    expect(await pastWorkForBooking(db, b.id, best.id)).toBeNull();
  });

  it("the estimate is the highest eligible price rounded up to $25, with the middle as the softer number", async () => {
    await pro(41000);
    await pro(55010);
    const [b] = await db.insert(bookings).values({ state: "INTAKE", zip: "94061", partyDate: "2027-05-08", timeOfDay: "afternoon" }).returning({ id: bookings.id });
    const brief: Brief = { zip: "94061", occasion: "birthday", date: "2027-05-08", time_of_day: "afternoon", kids: 12, adults: 15, theme: "Principaltest", priorities: { decor: { wish: "must_have" } } };
    await db.update(bookings).set({ brief: brief as Record<string, unknown> }).where(eq(bookings.id, b.id));
    const e = await estimateFor({ db, clock, config, includeSample: false }, b.id, "decor");
    expect(e).not.toBeNull();
    expect(e!.estimateCents % config.pricing.estimate_round_cents).toBe(0);
    expect(e!.estimateCents).toBeGreaterThanOrEqual(55010);
    expect(e!.middleCents).toBeLessThanOrEqual(e!.estimateCents);
  });
});
