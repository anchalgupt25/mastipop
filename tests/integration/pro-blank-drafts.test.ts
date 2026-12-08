// Blank pro drafts (decisions 2026-12-07): opening /pro used to create a pro record on every visit
// (new browsers, link previews, crawlers), so the founder's board filled with "No name yet" rows.
// Now the first screen is drawn from a blank profile with nothing saved; a record starts at the first
// answer. Drafts that never got an answer are hidden from the board, and the founder can clear the
// ones older than a day.
import { afterAll, describe, expect, it } from "vitest";
import { desc, eq, inArray } from "drizzle-orm";
import { config } from "@/config";
import { funnelEvents, messages, opsAudit, scheduledJobs, vendors } from "@/db/schema";
import { blankDraftCount, clearBlankDrafts } from "@/ops/blank-drafts";
import { reviewList } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { MemoryMediaStore } from "@/vendor/media";
import { blankOnboarding, createVendor, getOnboarding, saveVendorField } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const DAY = 86_400_000;
/** As src/server/vendor-onboarding.ts records chat (that module is server-only). */
const say = (vendorId: string, from: "mia" | "me", text: string) =>
  db.insert(messages).values({ thread: `vendor:${vendorId}`, direction: from === "mia" ? "out" : "in", channel: "web", body: text, mode: "log" });
function setup(at = "2026-12-07T18:00:00Z") {
  const clock = new FakeClock(new Date(at));
  return { clock, deps: { db, clock, config }, media: new MemoryMediaStore() };
}

describe("the first screen saves nothing", () => {
  it("a blank profile asks the same first question as a brand-new record", async () => {
    const { deps } = setup();
    const blank = blankOnboarding(config);
    const id = await createVendor(deps);
    const fresh = await getOnboarding(deps, id);
    expect(blank.step).toEqual(fresh.step);
    expect(blank.nextMissing).toEqual(fresh.nextMissing);
    expect(blank.profile.state).toBe("STARTED");
  });

  it("drawing the blank profile writes no rows", async () => {
    const before = (await db.select({ id: vendors.id }).from(vendors)).length;
    blankOnboarding(config);
    expect((await db.select({ id: vendors.id }).from(vendors)).length).toBe(before);
  });
});

describe("the founder's board", () => {
  it("hides a draft with no answers, no messages and no phone or email", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect((await reviewList(db)).some((r) => r.id === id)).toBe(false);
  });

  it("shows a pro once they've answered", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect((await saveVendorField(deps, id, "experience", "3_10")).ok).toBe(true);
    expect((await reviewList(db)).some((r) => r.id === id)).toBe(true);
  });

  it("shows a pro who wrote to Mia, even if nothing was saved from it", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    await say(id, "mia", "How long have you been making parties special?");
    expect((await reviewList(db)).some((r) => r.id === id)).toBe(false);
    await say(id, "me", "hello?");
    expect((await reviewList(db)).some((r) => r.id === id)).toBe(true);
  });

  it("shows a pro who signed in with a code (record made with their phone)", async () => {
    const { deps } = setup();
    const id = await createVendor(deps, { phone: `+1555${String(Date.now()).slice(-7)}` });
    expect((await reviewList(db)).some((r) => r.id === id)).toBe(true);
  });
});

describe("clearing old blank drafts", () => {
  it("counts blank drafts, and clears only the ones older than a day", async () => {
    const old = setup("2026-11-01T18:00:00Z");
    const oldBlank = await createVendor(old.deps);
    const oldAnswered = await createVendor(old.deps);
    await saveVendorField(old.deps, oldAnswered, "experience", "3_10");
    const now = setup(new Date(Date.now()).toISOString());
    const newBlank = await createVendor(now.deps);

    const count = await blankDraftCount(db, now.clock);
    expect(count.total).toBeGreaterThanOrEqual(2);
    expect(count.clearable).toBeGreaterThanOrEqual(1);

    const r = await clearBlankDrafts({ db, clock: now.clock, media: now.media }, { actor: "founder" });
    expect(r.removed).toBeGreaterThanOrEqual(1);

    const left = (await db.select({ id: vendors.id }).from(vendors).where(inArray(vendors.id, [oldBlank, oldAnswered, newBlank]))).map((v) => v.id);
    expect(left).not.toContain(oldBlank);
    expect(left).toContain(oldAnswered);
    expect(left).toContain(newBlank); // under a day: they may still be on the page
    expect(await db.select().from(scheduledJobs).where(eq(scheduledJobs.entityId, oldBlank))).toEqual([]);
    expect(await db.select().from(funnelEvents).where(eq(funnelEvents.sessionId, oldBlank))).toEqual([]);
    expect((await blankDraftCount(db, now.clock)).clearable).toBe(0);

    const [audit] = await db.select().from(opsAudit).where(eq(opsAudit.action, "blank_drafts_cleared")).orderBy(desc(opsAudit.at)).limit(1);
    expect(audit?.actor).toBe("founder");
  });

  it("with nothing to clear, says so and logs nothing", async () => {
    const now = setup(new Date(Date.now() + 365 * DAY).toISOString());
    await clearBlankDrafts({ db, clock: now.clock, media: now.media }, { actor: "founder" });
    const r = await clearBlankDrafts({ db, clock: now.clock, media: now.media }, { actor: "founder" });
    expect(r.removed).toBe(0);
  });
});
