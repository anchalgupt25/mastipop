// Flow 05 step 1t (founder 2026-12-11): can an activity pro bring kids' tables and chairs, and does it
// cost more? If so, each activity price keeps the extra in integer cents, set by the pro and checked by code.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { config } from "@/config";
import { vendorPackages, vendorServices, vendors } from "@/db/schema";
import { reviewDetail } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { confirmPackage, getOnboarding, savePackage, setKidsSeating, setSeatingExtra } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
const deps = () => ({ db, clock: new FakeClock(new Date("2026-12-11T18:00:00Z")), config });

async function pro(state = "PROFILE_DRAFT", categories = ["activities"]) {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db
    .insert(vendors)
    .values({
      contactName: "Asha K",
      categories,
      phone: `+1558${tag.slice(-7)}`,
      onboardingState: state,
      submittedAt: ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(state) ? null : new Date(),
      experience: "3_10",
      contactEmail: "pro@example.com",
      motivations: ["more_bookings"],
      onboardingFlags: { categories_ok: true, "specialties_ok:activities": true, "specialties_ok:decor": true },
    })
    .returning({ id: vendors.id });
  await db.insert(vendorServices).values({ vendorId: v.id, category: "activity", subtype: "activities", specialties: ["slime"], activityAges: { slime: { safe_min: 4, best_min: 5, best_max: 9 } } });
  if (categories.includes("decor")) await db.insert(vendorServices).values({ vendorId: v.id, category: "decor", subtype: "decor", specialties: [] });
  return v.id;
}

const needs = async (id: string) => {
  const [s] = await db.select({ n: vendorServices.venueNeeds }).from(vendorServices).where(and(eq(vendorServices.vendorId, id), eq(vendorServices.category, "activity")));
  return s.n;
};
const slime = { category: "activities", name: "Slime party", priceRule: "flat" as const, baseCents: 30000, capKids: 15 };

describe("the answer", () => {
  it("Yes then Costs more is stored on the activities service, and the step moves on", async () => {
    const id = await pro();
    expect((await getOnboarding(deps(), id)).step).toMatchObject({ id: "1t", variant: "brings" });
    let r = await setKidsSeating(deps(), id, { brings: true });
    expect(r.ok).toBe(true);
    expect(r.step).toMatchObject({ id: "1t", variant: "cost" });
    r = await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    expect(r.ok).toBe(true);
    expect(await needs(id)).toEqual({ kids_seating: "pro_brings", seating_costs_more: true });
    expect(r.step.id).toBe("1c");
    expect((await loadProfile(db, id)).kidsSeating).toEqual({ brings: true, costsMore: true });
  });

  it("No means the venue must provide seating", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: false });
    expect(await needs(id)).toEqual({ kids_seating: "venue_provides" });
    expect((await loadProfile(db, id)).kidsSeating).toEqual({ brings: false, costsMore: null });
  });

  it("isn't taken from a pro with no activities", async () => {
    const tag = `${Date.now()}${n++}`;
    const [v] = await db.insert(vendors).values({ contactName: "D", categories: ["decor"], phone: `+1559${tag.slice(-7)}` }).returning({ id: vendors.id });
    expect((await setKidsSeating(deps(), v.id, { brings: true, costsMore: false })).ok).toBe(false);
  });

  it("is locked once the profile is sent, like prices", async () => {
    const id = await pro("IN_REVIEW");
    expect((await setKidsSeating(deps(), id, { brings: false })).ok).toBe(false);
  });
});

describe("activity prices when bringing seating costs more", () => {
  it("an activity price can't be confirmed without the extra; with it, both prices are kept", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    const draft = await savePackage(deps(), id, slime);
    expect(draft.ok).toBe(true);
    const blocked = await confirmPackage(deps(), id, draft.packageId!);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toMatch(/tables and chairs/);
    expect((await setSeatingExtra(deps(), id, draft.packageId!, 5000)).ok).toBe(true);
    expect((await confirmPackage(deps(), id, draft.packageId!)).ok).toBe(true);
    const [row] = await db.select().from(vendorPackages).where(eq(vendorPackages.id, draft.packageId!));
    expect({ base: row.baseCents, extra: row.seatingExtraCents }).toEqual({ base: 30000, extra: 5000 });
  });

  it("saved straight from the price form with the extra", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    const r = await savePackage(deps(), id, { ...slime, seatingExtraCents: 4000 });
    expect((await confirmPackage(deps(), id, r.packageId!)).ok).toBe(true);
  });

  it("refuses an extra that isn't whole cents above zero", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    const r = await savePackage(deps(), id, slime);
    expect((await setSeatingExtra(deps(), id, r.packageId!, 0)).ok).toBe(false);
    expect((await setSeatingExtra(deps(), id, r.packageId!, 12.5)).ok).toBe(false);
  });

  it("no extra is kept when it's the same price, and other areas never get one", async () => {
    const id = await pro("PROFILE_DRAFT", ["activities", "decor"]);
    await setKidsSeating(deps(), id, { brings: true, costsMore: false });
    const a = await savePackage(deps(), id, { ...slime, seatingExtraCents: 4000 });
    const d = await savePackage(deps(), id, { category: "decor", name: "Arch", priceRule: "flat", baseCents: 20000, seatingExtraCents: 4000 });
    const rows = await db.select().from(vendorPackages).where(eq(vendorPackages.serviceId, (await db.select().from(vendorPackages).where(eq(vendorPackages.id, a.packageId!)))[0].serviceId));
    expect(rows[0].seatingExtraCents).toBeNull();
    const [dr] = await db.select().from(vendorPackages).where(eq(vendorPackages.id, d.packageId!));
    expect(dr.seatingExtraCents).toBeNull();
    expect((await confirmPackage(deps(), id, a.packageId!)).ok).toBe(true);
  });

  it("changing to Costs more later sends confirmed activity prices back to drafts until the extra is added", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: true, costsMore: false });
    const r = await savePackage(deps(), id, slime);
    await confirmPackage(deps(), id, r.packageId!);
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    const p = await loadProfile(db, id);
    expect(p.packages[0].confirmed).toBe(false);
    expect(p.flags.prices_done).toBeUndefined();
  });

  it("changing to No (or same price) clears the extras", async () => {
    const id = await pro();
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    const r = await savePackage(deps(), id, { ...slime, seatingExtraCents: 5000 });
    await setKidsSeating(deps(), id, { brings: false });
    const [row] = await db.select().from(vendorPackages).where(eq(vendorPackages.id, r.packageId!));
    expect(row.seatingExtraCents).toBeNull();
  });
});

describe("the founder's review screen", () => {
  it("shows the answer and both prices", async () => {
    const id = await pro("PROFILE_DRAFT");
    await setKidsSeating(deps(), id, { brings: true, costsMore: true });
    await savePackage(deps(), id, { ...slime, seatingExtraCents: 5000 });
    const d = await reviewDetail(db, id);
    expect(d?.kidsSeating).toBe("Can bring kids' tables and chairs, for an extra price");
    expect(d?.prices[0].price).toBe("$300 flat, up to 15 kids; $350 with kids' tables and chairs");
  });
});
