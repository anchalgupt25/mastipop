// Flow 03: the package is built once from the brief, opening it moves the booking to PACKAGE_SHOWN
// through transition(), and every change is a new snapshot version. Uses the seed's sample pros.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { config as baseConfig } from "@/config";

// These cover the package as the parent sees it; the founder review step has its own tests (package-review.test.ts).
const config = { ...baseConfig, package_review: { ...baseConfig.package_review, enabled: false } };
import { bookings, funnelEvents, intakeSessions, packageSnapshots, transitions } from "@/db/schema";
import type { Brief } from "@/intake/fields";
import { loadOffers } from "@/package/store";
import { chooseOption, openPackage, sampleProsAllowed } from "@/server/package";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);
const deps = { db, clock: new FakeClock(new Date("2027-01-05T18:00:00Z")), config };

const brief: Brief = {
  zip: "94538",
  occasion: "birthday",
  date: "2027-02-20",
  kids: 15,
  adults: 20,
  theme: "Jungle",
  child: { names: ["Test"] },
  priorities: { decor: { wish: "must_have" }, cake: { wish: "must_have" }, activities: { wish: "nice_to_have" }, rentals: { wish: "dont_want" } },
  cake: { style: "theme", diet: ["eggless"] },
  activities: { ranked: [{ name: "Slime making", id: "slime_making", source: "list" }] },
  budget_cents: 120000,
  budget_firm: true,
};

async function finishedIntake(b: Brief = brief) {
  const [bk] = await db.insert(bookings).values({ brief: b, zip: b.zip, intakeCompletedAt: new Date() }).returning({ id: bookings.id });
  const [s] = await db.insert(intakeSessions).values({ bookingId: bk.id }).returning({ id: intakeSessions.id });
  return { bookingId: bk.id, sessionId: s.id };
}

describe("the host's package", () => {
  it("is built from the price table, saved as version 1, and moves the booking to PACKAGE_SHOWN", async () => {
    const ids = await finishedIntake();
    const r = await openPackage(deps, ids);
    if (r.status !== "ok") throw new Error(r.status);
    const p = r.snapshot;
    expect(p.version).toBe(1);
    expect(p.lines.map((l) => l.area)).toEqual(["decor", "activities", "cake"]);
    // The local seed's sample pros cover every area, so the package always has a line for each.
    expect(p.totalCents).toBe(p.lines.reduce((s, l) => s + l.hostLineCents, 0));
    expect(p.totalCents).toBeLessThanOrEqual(120000);
    expect(p.lines.find((l) => l.area === "cake")!.why).toContain("Eggless, as you asked");

    const [bk] = await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, ids.bookingId));
    expect(bk.state).toBe("PACKAGE_SHOWN");
    const log = await db.select().from(transitions).where(and(eq(transitions.entityId, ids.bookingId), eq(transitions.toState, "PACKAGE_SHOWN")));
    expect(log).toHaveLength(1);
    const ev = await db.select().from(funnelEvents).where(and(eq(funnelEvents.bookingId, ids.bookingId), eq(funnelEvents.event, "package_view")));
    expect(ev).toHaveLength(1);

    // Opening again shows the same package; nothing is rebuilt.
    const again = await openPackage(deps, ids);
    expect(again.status === "ok" && again.snapshot.version).toBe(1);
    expect(await db.select().from(packageSnapshots).where(eq(packageSnapshots.bookingId, ids.bookingId))).toHaveLength(1);
  });

  it("choosing another option saves a new version; a stale version is turned away", async () => {
    const ids = await finishedIntake();
    const r = await openPackage(deps, ids);
    if (r.status !== "ok") throw new Error(r.status);
    const other = r.snapshot.options.decor![0];
    const chosen = await chooseOption(deps, { ...ids, area: "decor", pkgId: other.pkgId, expectedVersion: 1 });
    expect(chosen.ok).toBe(true);
    if (!chosen.ok) return;
    expect(chosen.snapshot.version).toBe(2);
    expect(chosen.snapshot.lines.find((l) => l.area === "decor")!.pkgId).toBe(other.pkgId);
    expect(chosen.snapshot.totalCents).toBe(chosen.snapshot.lines.reduce((s, l) => s + l.hostLineCents, 0));

    const stale = await chooseOption(deps, { ...ids, area: "decor", pkgId: r.snapshot.lines[0].pkgId, expectedVersion: 1 });
    expect(stale).toMatchObject({ ok: false, reason: expect.stringMatching(/changed/) });
    const unknown = await chooseOption(deps, { ...ids, area: "decor", pkgId: "00000000-0000-4000-8000-00000000dead", expectedVersion: 2 });
    expect(unknown.ok).toBe(false);
  });

  it("a must-have above a firm budget saves nothing and leaves the booking in INTAKE", async () => {
    const ids = await finishedIntake({ ...brief, budget_cents: 10000 });
    const r = await openPackage(deps, ids);
    expect(r.status).toBe("over_budget");
    expect(await db.select().from(packageSnapshots).where(eq(packageSnapshots.bookingId, ids.bookingId))).toHaveLength(0);
    const [bk] = await db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, ids.bookingId));
    expect(bk.state).toBe("INTAKE");
  });

  it("sample pros are never offered on the production site", async () => {
    expect(sampleProsAllowed({ VERCEL_ENV: "production" })).toBe(false);
    expect(sampleProsAllowed({ VERCEL_ENV: "preview" })).toBe(true);
    expect((await loadOffers(db, { includeSample: false })).some((o) => o.sample)).toBe(false);
    expect((await loadOffers(db, { includeSample: true })).some((o) => o.sample)).toBe(true);
  });
});
