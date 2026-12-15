// Flow 05 step 1d (founder 2026-12-11): ages per activity, saved by code after a tap, checked by code,
// editable later like photos. Shown on the founder's review screen.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { config } from "@/config";
import { vendorServices, vendors } from "@/db/schema";
import { reviewDetail } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { getOnboarding, saveActivityAges } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
const deps = () => ({ db, clock: new FakeClock(new Date("2026-12-11T18:00:00Z")), config });

async function pro(state: string, activities: string[], extra: Partial<typeof vendors.$inferInsert> = {}) {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db
    .insert(vendors)
    .values({
      contactName: "Asha K",
      categories: ["activities"],
      phone: `+1557${tag.slice(-7)}`,
      onboardingState: state,
      submittedAt: ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(state) ? null : new Date(),
      experience: "3_10",
      contactEmail: "pro@example.com",
      motivations: ["more_bookings"],
      onboardingFlags: { categories_ok: true, "specialties_ok:activities": true },
      ...extra,
    })
    .returning({ id: vendors.id });
  await db.insert(vendorServices).values({ vendorId: v.id, category: "activity", subtype: "activities", specialties: activities });
  return v.id;
}

const stored = async (id: string) => {
  const [s] = await db.select({ a: vendorServices.activityAges }).from(vendorServices).where(and(eq(vendorServices.vendorId, id), eq(vendorServices.category, "activity")));
  return s.a;
};

describe("saving ages for an activity", () => {
  it("stores the youngest safe age and best range per activity, and moves to the next one", async () => {
    const id = await pro("PROFILE_DRAFT", ["slime", "magic", "Bollywood dance"]);
    expect((await getOnboarding(deps(), id)).step).toMatchObject({ id: "1d", variant: "slime" });
    const r = await saveActivityAges(deps(), id, "slime", { safeMin: 4, bestMin: 5, bestMax: 9 });
    expect(r.ok).toBe(true);
    expect(await stored(id)).toEqual({ slime: { safe_min: 4, best_min: 5, best_max: 9 } });
    expect(r.step).toMatchObject({ id: "1d", variant: "magic" });
    const p = await loadProfile(db, id);
    expect(p.activityAges.slime).toEqual({ safeMin: 4, bestMin: 5, bestMax: 9 });
  });

  it("their own words get ages too", async () => {
    const id = await pro("PROFILE_DRAFT", ["Bollywood dance"]);
    expect((await saveActivityAges(deps(), id, "Bollywood dance", { safeMin: 3, bestMin: 5, bestMax: 12 })).ok).toBe(true);
    expect((await loadProfile(db, id)).activityAges["Bollywood dance"]).toEqual({ safeMin: 3, bestMin: 5, bestMax: 12 });
  });

  it("refuses a best range that starts below the safe age, and saves nothing", async () => {
    const id = await pro("PROFILE_DRAFT", ["slime"]);
    const r = await saveActivityAges(deps(), id, "slime", { safeMin: 4, bestMin: 3, bestMax: 8 });
    expect(r.ok).toBe(false);
    expect(await stored(id)).toEqual({});
  });

  it("refuses an activity they haven't said they run", async () => {
    const id = await pro("PROFILE_DRAFT", ["slime"]);
    const r = await saveActivityAges(deps(), id, "henna", { safeMin: 4, bestMin: 5, bestMax: 9 });
    expect(r.ok).toBe(false);
    expect(await stored(id)).toEqual({});
  });

  it("skipping saves 'not yet' so it isn't asked again; with several it says why ages help", async () => {
    const id = await pro("PROFILE_DRAFT", ["slime", "magic"]);
    const r = await saveActivityAges(deps(), id, "slime", null);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.notice).toMatch(/2-year-old/);
    expect(await stored(id)).toEqual({ slime: null });
    expect(r.step).toMatchObject({ id: "1d", variant: "magic" });
  });

  it("can change ages later while the profile is being reviewed", async () => {
    for (const state of ["IN_REVIEW", "NEEDS_INFO"]) {
      const id = await pro(state, ["slime"]);
      expect((await saveActivityAges(deps(), id, "slime", { safeMin: 5, bestMin: 6, bestMax: 10 })).ok).toBe(true);
      expect((await loadProfile(db, id)).activityAges.slime).toEqual({ safeMin: 5, bestMin: 6, bestMax: 10 });
    }
  });

  it("once approved, ages change through My profile and wait for the founder (decisions 2026-12-14)", async () => {
    for (const state of ["APPROVED", "ACTIVE"]) {
      const id = await pro(state, ["slime"]);
      const before = (await loadProfile(db, id)).activityAges.slime;
      expect(await saveActivityAges(deps(), id, "slime", { safeMin: 5, bestMin: 6, bestMax: 10 })).toMatchObject({ ok: false, reason: expect.stringMatching(/My profile/) });
      expect((await loadProfile(db, id)).activityAges.slime).toEqual(before);
    }
  });

  it("not while the check runs, and not once declined", async () => {
    for (const state of ["PRE_VETTED", "DECLINED"]) {
      const id = await pro(state, ["slime"]);
      expect((await saveActivityAges(deps(), id, "slime", { safeMin: 5, bestMin: 6, bestMax: 10 })).ok).toBe(false);
    }
  });
});

describe("the founder's review screen", () => {
  it("lists each activity with its ages, and 'Not given' for a skipped one", async () => {
    const id = await pro("IN_REVIEW", ["slime", "magic"]);
    await saveActivityAges(deps(), id, "slime", { safeMin: 4, bestMin: 5, bestMax: 9 });
    await saveActivityAges(deps(), id, "magic", null);
    const d = await reviewDetail(db, id);
    expect(d?.activityAges).toEqual([
      { activity: "Slime making", ages: "Safe from 4. Best for 5 to 9." },
      { activity: "Magic shows", ages: "Not given" },
    ]);
  });
});
