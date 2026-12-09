// Flow 05 "Your photos" (founder 2026-12-08): a pro can remove, add and so replace photos at any point
// before approval and after it. Removing deletes the row and the file. Under the minimum, submitting
// waits. After approval, a new photo waits for the founder's check; removing takes effect at once.
import { afterAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { config } from "@/config";
import { portfolioItems, vendorReviewNotes, vendors } from "@/db/schema";
import { photoLooksFine, reviewDetail } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { loadProfile } from "@/vendor/load";
import { MemoryMediaStore } from "@/vendor/media";
import { addPhoto, removePhoto, submitForReview } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
const jpeg = (seed: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 64 }, (_, i) => (seed * 37 + i + n) % 256)]);
const min = config.vendor_p0.min_work_photos_alpha;

function setup() {
  const clock = new FakeClock(new Date("2026-12-08T18:00:00Z"));
  const media = new MemoryMediaStore();
  const deps = { db, clock, config, media };
  return { clock, media, deps };
}

async function pro(state: string, extra: Partial<typeof vendors.$inferInsert> = {}) {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db
    .insert(vendors)
    .values({ contactName: "Meena Rao", categories: ["decor"], phone: `+1556${tag.slice(-7)}`, onboardingState: state, submittedAt: ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"].includes(state) ? null : new Date(), ...extra })
    .returning({ id: vendors.id });
  return v.id;
}

async function withPhotos(deps: ReturnType<typeof setup>["deps"], id: string, count: number) {
  for (let i = 0; i < count; i++) expect((await addPhoto(deps, id, { bytes: jpeg(i + 1), ownWork: true })).ok).toBe(true);
  return db.select().from(portfolioItems).where(eq(portfolioItems.vendorId, id));
}

const notes = (id: string) => db.select().from(vendorReviewNotes).where(eq(vendorReviewNotes.vendorId, id)).orderBy(desc(vendorReviewNotes.createdAt));

describe("removing a photo", () => {
  it("deletes the row and the file in storage", async () => {
    const { deps, media } = setup();
    const id = await pro("PROFILE_DRAFT");
    const [first] = await withPhotos(deps, id, 2);
    expect(media.files.has(first.storagePath)).toBe(true);
    const r = await removePhoto(deps, id, first.id);
    expect(r.ok).toBe(true);
    expect(await db.select().from(portfolioItems).where(eq(portfolioItems.id, first.id))).toHaveLength(0);
    expect(media.files.has(first.storagePath)).toBe(false);
  });

  it("can't touch another pro's photo", async () => {
    const { deps, media } = setup();
    const mine = await pro("PROFILE_DRAFT");
    const theirs = await pro("PROFILE_DRAFT");
    const [ph] = await withPhotos(deps, theirs, 1);
    const r = await removePhoto(deps, mine, ph.id);
    expect(r.ok).toBe(false);
    expect(await db.select().from(portfolioItems).where(eq(portfolioItems.id, ph.id))).toHaveLength(1);
    expect(media.files.has(ph.storagePath)).toBe(true);
  });

  it("the same photo can be added again after it's removed (replace)", async () => {
    const { deps } = setup();
    const id = await pro("PROFILE_DRAFT");
    const [ph] = await withPhotos(deps, id, 1);
    await removePhoto(deps, id, ph.id);
    expect((await addPhoto(deps, id, { bytes: jpeg(1), ownWork: true })).ok).toBe(true);
  });
});

describe("under the minimum", () => {
  it("removing is allowed, with a plain note; submitting waits until they're back at the minimum", async () => {
    const { deps } = setup();
    const id = await pro("PROFILE_DRAFT");
    const rows = await withPhotos(deps, id, min);
    const r = await removePhoto(deps, id, rows[0].id);
    expect(r.ok).toBe(true);
    expect(r.ok && r.notice).toBe(`That leaves ${min - 1} photo${min - 1 === 1 ? "" : "s"}. Please add 1 more before you submit.`);
    const sub = await submitForReview(deps, id);
    expect(sub.ok).toBe(false);
  });

  it("in review: allowed, and the note says the team needs the minimum", async () => {
    const { deps } = setup();
    const id = await pro("IN_REVIEW");
    const rows = await withPhotos(deps, id, min);
    const r = await removePhoto(deps, id, rows[0].id);
    expect(r.ok && r.notice).toContain("finish your review");
  });
});

describe("after sending for review", () => {
  it("a change is noted once in the founder's thread, not once per photo", async () => {
    const { deps, clock } = setup();
    const id = await pro("IN_REVIEW");
    const rows = await withPhotos(deps, id, 2);
    await removePhoto(deps, id, rows[0].id);
    const t = await notes(id);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ author: "pro", kind: "photos" });
    clock.advanceHours(2);
    await addPhoto(deps, id, { bytes: jpeg(50), ownWork: true });
    expect(await notes(id)).toHaveLength(2);
  });

  it("new photos in review don't need a separate check: the founder reviews them all", async () => {
    const { deps } = setup();
    const id = await pro("NEEDS_INFO");
    const rows = await withPhotos(deps, id, 1);
    expect(rows[0].needsCheckAt).toBeNull();
  });
});

describe("after approval", () => {
  it("a new photo waits for the founder's check; Looks fine clears it", async () => {
    const { deps } = setup();
    const id = await pro("APPROVED");
    const r = await addPhoto(deps, id, { bytes: jpeg(7), ownWork: true });
    expect(r.ok && r.notice).toBe("Thanks. The MastiPop team will take a quick look before clients see it.");
    const [row] = await db.select().from(portfolioItems).where(eq(portfolioItems.vendorId, id));
    expect(row.needsCheckAt).not.toBeNull();
    expect((await loadProfile(db, id)).photos[0].needsCheck).toBe(true);
    expect((await notes(id))[0]).toMatchObject({ author: "pro", kind: "photos" });
    const detail = await reviewDetail(db, id);
    expect(detail!.photosToCheck).toEqual([row.id]);
    expect((await photoLooksFine({ db, clock: deps.clock, config, send: createSenders({ mode: "log", outbox: new MemoryOutbox() }) }, { vendorId: id, photoId: row.id, actor: "ops@example.com" })).ok).toBe(true);
    const [after] = await db.select().from(portfolioItems).where(eq(portfolioItems.id, row.id));
    expect(after.needsCheckAt).toBeNull();
    expect((await reviewDetail(db, id))!.photosToCheck).toEqual([]);
  });

  it("removing takes effect at once, and they stay live", async () => {
    const { deps, media } = setup();
    const id = await pro("ACTIVE");
    const [ph] = await withPhotos(deps, id, 1);
    expect((await removePhoto(deps, id, ph.id)).ok).toBe(true);
    expect(media.files.size).toBe(0);
    const [v] = await db.select({ s: vendors.onboardingState }).from(vendors).where(eq(vendors.id, id));
    expect(v.s).toBe("ACTIVE");
  });
});

describe("when photos can't change", () => {
  it.each(["DECLINED", "PRE_VETTED"])("%s: no adding or removing", async (state) => {
    const { deps } = setup();
    const id = await pro("PROFILE_DRAFT");
    const [ph] = await withPhotos(deps, id, 1);
    await db.update(vendors).set({ onboardingState: state }).where(eq(vendors.id, id));
    expect((await addPhoto(deps, id, { bytes: jpeg(9), ownWork: true })).ok).toBe(false);
    expect((await removePhoto(deps, id, ph.id)).ok).toBe(false);
    expect(await db.select().from(portfolioItems).where(and(eq(portfolioItems.vendorId, id)))).toHaveLength(1);
  });
});
