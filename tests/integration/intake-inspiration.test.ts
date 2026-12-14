// Flow 10 steps 6e/6f: the family's own pictures. Only real photos, up to 6 per area, no repeats, and
// an answer can only point at this family's own live pictures.
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { config } from "@/config";
import { inspirationPhotos } from "@/db/schema";
import { addInspiration, listInspiration, removeInspiration } from "@/intake/inspiration";
import { answer, getIntake, markEarlySave, startIntake } from "@/intake/session";
import { FakeClock } from "@/time";
import { MemoryMediaStore } from "@/vendor/media";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const deps = () => ({ db, clock: new FakeClock(new Date("2026-12-14T18:00:00Z")), config });
const media = new MemoryMediaStore();
const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, n + 1, n + 2]);

async function intake() {
  const s = await startIntake(deps(), { source: "direct", utm: {}, device: "phone" });
  return s;
}

describe("the family's pictures", () => {
  it("saves a real photo to the private store under the booking, and lists it", async () => {
    const s = await intake();
    const r = await addInspiration({ db, media, config }, s.bookingId, "decor", png(1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [row] = await db.select().from(inspirationPhotos).where(eq(inspirationPhotos.id, r.id));
    expect(row).toMatchObject({ bookingId: s.bookingId, area: "decor", contentType: "image/png", storagePath: `inspiration/${s.bookingId}/${r.id}` });
    expect(media.files.has(row.storagePath)).toBe(true);
    expect(await listInspiration(db, s.bookingId, "decor")).toEqual([{ id: r.id, area: "decor" }]);
    expect(await listInspiration(db, s.bookingId, "cake")).toEqual([]);
  });

  it("turns away a file that isn't a photo, a repeat, and a seventh picture", async () => {
    const s = await intake();
    const d = { db, media, config };
    expect(await addInspiration(d, s.bookingId, "cake", new TextEncoder().encode("%PDF-1.4 hello"))).toMatchObject({ ok: false });
    expect((await addInspiration(d, s.bookingId, "cake", png(10))).ok).toBe(true);
    expect(await addInspiration(d, s.bookingId, "cake", png(10))).toMatchObject({ ok: false, reason: "You've already added that picture." });
    for (let i = 11; i < 16; i++) expect((await addInspiration(d, s.bookingId, "cake", png(i * 3))).ok).toBe(true);
    expect(await addInspiration(d, s.bookingId, "cake", png(99))).toMatchObject({ ok: false, reason: expect.stringMatching(/Up to 6/) });
  });

  it("an answer can only use this family's own live pictures", async () => {
    const mine = await intake();
    const theirs = await intake();
    const d = { db, media, config };
    const a = await addInspiration(d, mine.bookingId, "decor", png(40));
    const b = await addInspiration(d, theirs.bookingId, "decor", png(41));
    if (!a.ok || !b.ok) throw new Error("setup");
    for (const [field, value] of [
      ["venue_status", "booked"],
      ["venue", { address: "1 Park Ave, Fremont" }],
      ["occasion", "birthday"],
      ["date", "2027-03-06"],
      ["time_of_day", "afternoon"],
      ["kids", 12],
      ["adults", 15],
      ["theme", "Pastel jungle"],
      ["loves", ["animals"]],
      ["priorities", { decor: { wish: "must_have", rating: 5 } }],
    ] as const) {
      expect(await answer(deps(), { sessionId: mine.sessionId, field, value })).toMatchObject({ ok: true });
    }
    await markEarlySave(deps(), mine.sessionId, "skipped");
    expect((await getIntake(deps(), mine.sessionId)).step).toMatchObject({ id: "6e", area: "decor" });
    expect(await answer(deps(), { sessionId: mine.sessionId, field: "inspiration_decor", value: { photos: [{ id: b.id }], fidelity: "exact" } })).toMatchObject({ ok: false });
    await removeInspiration(db, mine.bookingId, a.id);
    expect(await answer(deps(), { sessionId: mine.sessionId, field: "inspiration_decor", value: { photos: [{ id: a.id }], fidelity: "exact" } })).toMatchObject({ ok: false });
    const c = await addInspiration(d, mine.bookingId, "decor", png(42));
    if (!c.ok) throw new Error("setup");
    expect(await answer(deps(), { sessionId: mine.sessionId, field: "inspiration_decor", value: { photos: [{ id: c.id, note: "the balloon arch" }], fidelity: "close" } })).toMatchObject({ ok: true });
    expect((await getIntake(deps(), mine.sessionId)).brief.inspiration_decor).toEqual({ photos: [{ id: c.id, note: "the balloon arch" }], fidelity: "close" });
  });
});
