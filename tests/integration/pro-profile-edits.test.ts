// My profile (flow 05, founder 2026-12-14): an approved pro's change waits for the founder, and clients
// keep seeing the approved profile until Approve. Before approval a change saves; in review it's noted.
import { afterAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { config } from "@/config";
import { transitions, vendorPackages, vendorProfileEdits, vendorReviewNotes, vendorServices, vendors } from "@/db/schema";
import { FakeClock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { changeProfile, decideChange, pendingChanges, recentDecisions, withdrawChange } from "@/vendor/profile-edits";
import { testDb } from "./db";

const { db, close } = testDb();
const opsBefore = process.env.OPS_EMAILS;
process.env.OPS_EMAILS = "founder@example.com";
afterAll(async () => {
  process.env.OPS_EMAILS = opsBefore;
  await close();
});

let n = 0;
const clock = new FakeClock(new Date("2026-12-14T18:00:00Z"));
const sent: { to: string; subject?: string; body: string }[] = [];
const send = {
  email: async (m: { to: string; subject?: string; body: string }) => {
    sent.push(m);
    return { id: "x" };
  },
} as never;
const deps = () => ({ db, clock, config, send });

async function pro(state = "APPROVED") {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db
    .insert(vendors)
    .values({
      contactName: "Asha K",
      displayName: "Asha",
      bio: "Slime parties for little scientists.",
      city: "Fremont",
      categories: ["activities"],
      phone: `+1557${tag.slice(-7)}`,
      onboardingState: state,
      submittedAt: ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(state) ? null : new Date(),
      experience: "3_10",
      onboardingFlags: { categories_ok: true, "specialties_ok:activities": true, prices_done: true },
    })
    .returning({ id: vendors.id });
  const [s] = await db
    .insert(vendorServices)
    .values({ vendorId: v.id, category: "activity", subtype: "activities", specialties: ["slime", "face_painting"], activityAges: { slime: { safe_min: 4, best_min: 5, best_max: 9 } }, venueNeeds: { kids_seating: "venue_provides" } })
    .returning({ id: vendorServices.id });
  const [k1] = await db
    .insert(vendorPackages)
    .values({ serviceId: s.id, name: "Slime party", priceRule: "flat", baseCents: 30000, capKids: 15, publicPriceCents: 30000, confirmedAt: new Date() })
    .returning({ id: vendorPackages.id });
  const [k2] = await db
    .insert(vendorPackages)
    .values({ serviceId: s.id, name: "Face painting hour", priceRule: "hourly", rateCents: 12000, minHours: 1, publicPriceCents: 12000, confirmedAt: new Date() })
    .returning({ id: vendorPackages.id });
  return { id: v.id, k1: k1.id, k2: k2.id };
}

const live = async (id: string) => loadProfile(db, id);
const lastNote = async (id: string) =>
  (await db.select().from(vendorReviewNotes).where(eq(vendorReviewNotes.vendorId, id)).orderBy(desc(vendorReviewNotes.createdAt)).limit(1))[0];

describe("an approved pro's change waits for the founder", () => {
  it("clients keep the approved bio; the pro sees it waiting; the founder gets one email and a thread line", async () => {
    const { id } = await pro();
    sent.length = 0;
    const r = await changeProfile(deps(), id, { kind: "field", field: "bio", value: "Slime and science parties." });
    expect(r).toMatchObject({ ok: true, waiting: true, notice: expect.stringMatching(/check this change/) });
    expect((await live(id)).bio).toBe("Slime parties for little scientists.");
    const waiting = await pendingChanges(db, id);
    expect(waiting).toMatchObject([{ kind: "field", label: "About you", now: "Slime and science parties.", was: "Slime parties for little scientists." }]);
    expect(await lastNote(id)).toMatchObject({ author: "pro", kind: "change", body: "I changed: About you. Waiting for your check." });
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatch(/Clients see the old version until you approve it/);
  });

  it("a second change to the same thing replaces the waiting one; changes within the hour share one thread line", async () => {
    const { id } = await pro();
    sent.length = 0;
    await changeProfile(deps(), id, { kind: "field", field: "bio", value: "First try." });
    await changeProfile(deps(), id, { kind: "field", field: "bio", value: "Second try." });
    await changeProfile(deps(), id, { kind: "field", field: "display_name", value: "Asha's Slime Lab" });
    const waiting = await pendingChanges(db, id);
    expect(waiting.map((w) => [w.label, w.now])).toEqual([
      ["About you", "Second try."],
      ["Name clients see", "Asha's Slime Lab"],
    ]);
    expect((await lastNote(id)).body).toBe("I changed: About you, Name clients see. Waiting for your check.");
    expect(sent).toHaveLength(1);
  });

  it("going back to what clients see clears the waiting change", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "field", field: "bio", value: "Something new." });
    const r = await changeProfile(deps(), id, { kind: "field", field: "bio", value: "Slime parties for little scientists." });
    expect(r).toMatchObject({ ok: true, notice: expect.stringMatching(/nothing to check/) });
    expect(await pendingChanges(db, id)).toEqual([]);
  });

  it("a bad value is refused and nothing waits", async () => {
    const { id } = await pro();
    expect(await changeProfile(deps(), id, { kind: "field", field: "bio", value: "x".repeat(500) })).toMatchObject({ ok: false });
    expect(await pendingChanges(db, id)).toEqual([]);
  });

  it("the pro can cancel a waiting change", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "field", field: "city", value: "Milpitas" });
    const [w] = await pendingChanges(db, id);
    expect(await withdrawChange(deps(), id, w.id)).toMatchObject({ ok: true });
    expect(await pendingChanges(db, id)).toEqual([]);
    expect((await live(id)).city).toBe("Fremont");
    expect(await withdrawChange(deps(), id, w.id)).toMatchObject({ ok: false });
  });

  it("another pro can't cancel or decide it", async () => {
    const a = await pro();
    const b = await pro();
    await changeProfile(deps(), a.id, { kind: "field", field: "city", value: "Milpitas" });
    const [w] = await pendingChanges(db, a.id);
    expect(await withdrawChange(deps(), b.id, w.id)).toMatchObject({ ok: false });
    expect(await decideChange(deps(), { vendorId: b.id, editId: w.id, approve: true, actor: "founder@example.com" })).toMatchObject({ ok: false });
  });
});

describe("the founder decides", () => {
  it("Approve writes the change, logs the transition, and tells the pro in their thread", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "field", field: "bio", value: "Slime and science parties." });
    const [w] = await pendingChanges(db, id);
    expect(await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" })).toEqual({ ok: true });
    expect((await live(id)).bio).toBe("Slime and science parties.");
    const [row] = await db.select().from(vendorProfileEdits).where(eq(vendorProfileEdits.id, w.id));
    expect(row).toMatchObject({ state: "APPROVED", decidedBy: "founder@example.com" });
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entity, "profile_edit"), eq(transitions.entityId, w.id)));
    expect(t).toMatchObject({ fromState: "PENDING", toState: "APPROVED", actor: "founder" });
    expect(await lastNote(id)).toMatchObject({ author: "founder", kind: "change_decided", body: "Your change is live: About you." });
    expect((await recentDecisions(db, id, clock.now()))[0]).toMatchObject({ state: "APPROVED", label: "About you" });
    // Decided once: a second tap is refused.
    expect(await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" })).toMatchObject({ ok: false });
  });

  it("Not approved needs a note, keeps the live profile, and the pro sees why", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "field", field: "display_name", value: "Best Slime In The World" });
    const [w] = await pendingChanges(db, id);
    expect(await decideChange(deps(), { vendorId: id, editId: w.id, approve: false, actor: "founder@example.com" })).toMatchObject({ ok: false, reason: expect.stringMatching(/note/) });
    expect(await decideChange(deps(), { vendorId: id, editId: w.id, approve: false, note: "Please use your business name.", actor: "founder@example.com" })).toEqual({ ok: true });
    expect((await live(id)).displayName).toBe("Asha");
    expect((await recentDecisions(db, id, clock.now()))[0]).toMatchObject({ state: "DECLINED", note: "Please use your business name." });
    expect((await lastNote(id)).body).toBe("Your change wasn't approved: Name clients see. Please use your business name.");
  });

  it("a changed price stays confirmed when approved, and the old price shows until then", async () => {
    const { id, k1 } = await pro();
    const r = await changeProfile(deps(), id, { kind: "package", input: { packageId: k1, category: "activities", name: "Slime party", priceRule: "flat", baseCents: 35000, capKids: 15 } });
    expect(r).toMatchObject({ ok: true, waiting: true });
    let k = (await live(id)).packages.find((x) => x.id === k1)!;
    expect(k).toMatchObject({ baseCents: 30000, confirmed: true });
    const [w] = await pendingChanges(db, id);
    expect(w).toMatchObject({ label: "Price: Slime party", was: expect.stringMatching(/\$300/), now: expect.stringMatching(/\$350/) });
    await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    const p = await live(id);
    k = p.packages.find((x) => x.id === k1)!;
    expect(k).toMatchObject({ baseCents: 35000, confirmed: true, publicPriceCents: 35000 });
    expect(p.flags.prices_done).toBe(true);
  });

  it("a new price is added confirmed on Approve", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "package", input: { category: "activities", name: "Big slime lab", priceRule: "flat", baseCents: 50000, capKids: 25 } });
    expect((await live(id)).packages).toHaveLength(2);
    const [w] = await pendingChanges(db, id);
    expect(w.label).toBe("New price: Big slime lab");
    await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    expect((await live(id)).packages.find((x) => x.name === "Big slime lab")).toMatchObject({ confirmed: true, baseCents: 50000 });
  });

  it("removing a price waits too, and a newer change to the same price replaces it", async () => {
    const { id, k2 } = await pro();
    await changeProfile(deps(), id, { kind: "package_remove", packageId: k2 });
    expect((await pendingChanges(db, id)).map((w) => w.label)).toEqual(["Remove price: Face painting hour"]);
    await changeProfile(deps(), id, { kind: "package", input: { packageId: k2, category: "activities", name: "Face painting hour", priceRule: "hourly", rateCents: 13000, minHours: 1 } });
    expect((await pendingChanges(db, id)).map((w) => w.label)).toEqual(["Price: Face painting hour"]);
    await changeProfile(deps(), id, { kind: "package_remove", packageId: k2 });
    const [w] = await pendingChanges(db, id);
    await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    expect((await live(id)).packages.map((x) => x.id)).not.toContain(k2);
  });

  it("seating that costs more is approved with every extra, and the prices stay confirmed", async () => {
    const { id, k1, k2 } = await pro();
    expect(await changeProfile(deps(), id, { kind: "kids_seating", brings: true, costsMore: true, extras: { [k1]: 5000 } })).toMatchObject({ ok: false });
    expect(await changeProfile(deps(), id, { kind: "kids_seating", brings: true, costsMore: true, extras: { [k1]: 5000, [k2]: 2000 } })).toMatchObject({ ok: true, waiting: true });
    expect((await live(id)).kidsSeating).toEqual({ brings: false, costsMore: null });
    const [w] = await pendingChanges(db, id);
    await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    const p = await live(id);
    expect(p.kidsSeating).toEqual({ brings: true, costsMore: true });
    expect(p.packages.map((k) => [k.seatingExtraCents, k.confirmed])).toEqual(expect.arrayContaining([[5000, true], [2000, true]]));
  });

  it("ages and specialties wait, then go live", async () => {
    const { id } = await pro();
    await changeProfile(deps(), id, { kind: "activity_ages", activity: "slime", ages: { safeMin: 3, bestMin: 4, bestMax: 8 } });
    await changeProfile(deps(), id, { kind: "specialties", chip: "activities", picked: ["slime", "face_painting", "magic"] });
    expect((await live(id)).activityAges.slime).toEqual({ safeMin: 4, bestMin: 5, bestMax: 9 });
    for (const w of await pendingChanges(db, id)) await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    const p = await live(id);
    expect(p.activityAges.slime).toEqual({ safeMin: 3, bestMin: 4, bestMax: 8 });
    expect(p.specialties.activities).toEqual(expect.arrayContaining(["slime", "face_painting", "magic"]));
  });

  it("a change that no longer fits is refused on Approve and nothing is half-written", async () => {
    const { id, k1 } = await pro();
    await changeProfile(deps(), id, { kind: "package", input: { packageId: k1, category: "activities", name: "Slime party", priceRule: "flat", baseCents: 35000 } });
    const [w] = await pendingChanges(db, id);
    await db.delete(vendorPackages).where(eq(vendorPackages.id, k1)); // e.g. the founder removed it in /ops meanwhile
    const r = await decideChange(deps(), { vendorId: id, editId: w.id, approve: true, actor: "founder@example.com" });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/can't go live/) });
    const [row] = await db.select().from(vendorProfileEdits).where(eq(vendorProfileEdits.id, w.id));
    expect(row.state).toBe("PENDING");
  });
});

describe("before approval", () => {
  it("while signing up a change saves straight away, with nothing waiting", async () => {
    const { id } = await pro("PROFILE_DRAFT");
    expect(await changeProfile(deps(), id, { kind: "field", field: "bio", value: "New words." })).toEqual({ ok: true });
    expect((await live(id)).bio).toBe("New words.");
    expect(await pendingChanges(db, id)).toEqual([]);
  });

  it("in review it saves, and the founder's thread says what changed", async () => {
    const { id, k1 } = await pro("IN_REVIEW");
    expect((await changeProfile(deps(), id, { kind: "package", input: { packageId: k1, category: "activities", name: "Slime party", priceRule: "flat", baseCents: 32000, capKids: 15 } })).ok).toBe(true);
    const p = await live(id);
    expect(p.packages.find((k) => k.id === k1)).toMatchObject({ baseCents: 32000, confirmed: true });
    expect(p.flags.prices_done).toBe(true);
    expect(await pendingChanges(db, id)).toEqual([]);
    expect(await lastNote(id)).toMatchObject({ author: "pro", kind: "change", body: "I changed: Price: Slime party." });
  });

  it("a declined or removed pro can't change anything", async () => {
    const { id } = await pro("DECLINED");
    expect(await changeProfile(deps(), id, { kind: "field", field: "bio", value: "x" })).toMatchObject({ ok: false });
    const r = await pro();
    await db.update(vendors).set({ removedAt: new Date() }).where(eq(vendors.id, r.id));
    expect(await changeProfile(deps(), r.id, { kind: "field", field: "bio", value: "x" })).toMatchObject({ ok: false });
  });
});
