// Slice 7a: the founder's price table. Import from the rate-card workbook (preview, then apply in one
// transaction), download the same rows back, and the package builder uses them. /ops sign-in is
// allow-listed and separate from host sessions.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";
import { config } from "@/config";
import { createHostSession, hostFromSession } from "@/auth/host";
import { createOpsSession, endOpsSession, opsUser } from "@/auth/ops";
import { hosts, opsAudit, transitions, vendorServices, vendorSources, vendors } from "@/db/schema";
import { buildPackage } from "@/package/build";
import { loadOffers } from "@/package/store";
import { toCsv } from "@/ops/csv";
import { OPTION_COLUMNS, VENDOR_COLUMNS, readOptionsCsv, readVendorsCsv, writeOptionsCsv, writeVendorsCsv } from "@/ops/rate-card-sheet";
import { applyImport, planImport, proDetail, sheetRows } from "@/ops/price-table";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
// Leave the local database as it was: remove this run's pros (their prices go with their services).
afterAll(async () => {
  const mine = await db.select({ id: vendors.id }).from(vendors).where(like(vendors.sheetId, `T${run}%`));
  const ids = mine.map((v) => v.id);
  if (ids.length) {
    await db.delete(vendorSources).where(inArray(vendorSources.vendorId, ids));
    await db.delete(vendorServices).where(inArray(vendorServices.vendorId, ids));
    await db.delete(vendors).where(inArray(vendors.id, ids));
  }
  await close();
});
const clock = new FakeClock(new Date("2027-01-05T18:00:00Z"));
const run = Math.random().toString(36).slice(2, 7).toUpperCase();
const id = (n: number) => `T${run}${n}`;

const vendorsCsv = (rows: Record<string, string>[]) => toCsv([[...VENDOR_COLUMNS], ...rows.map((r) => VENDOR_COLUMNS.map((c) => r[c] ?? ""))]);
const optionsCsv = (rows: Record<string, string>[]) => toCsv([[...OPTION_COLUMNS], ...rows.map((r) => OPTION_COLUMNS.map((c) => r[c] ?? ""))]);

const VENDORS = vendorsCsv([
  {
    "Vendor ID": id(1),
    "Business name": `Test Garden Decor ${run}`,
    "Contact name": "Asha",
    Email: `decor-${run}@example.com`,
    "Instagram or website": `instagram.com/testgarden${run}`,
    "Main category": "Balloons & decor",
    "Areas served (cities or ZIPs)": "94536–94539, Milpitas",
    "Travel or delivery fee": "Free in Fremont, $20 outside",
    "Usual lead time (days)": "7",
    "Baker permit": "Not a baker",
    "Open to custom or themed work?": "Yes",
  },
  {
    "Vendor ID": id(2),
    "Business name": `Test Slime Studio ${run}`,
    "Main category": "Kids' activities",
    "Areas served (cities or ZIPs)": "Fremont, San Jose",
    "Usual lead time (days)": "5",
    "Baker permit": "Not a baker",
  },
]);
const OPTIONS = optionsCsv([
  { "Vendor ID": id(1), Category: "Balloons & decor", "Option name": "Garland and name sign", Tier: "Simple", "What's included": "6 ft garland, name sign", "Price rule": "Flat", "Public price ($)": "180", "Can match a theme?": "Yes" },
  { "Vendor ID": id(1), Category: "Balloons & decor", "Option name": "Arch and backdrop", Tier: "Standard", "Price rule": "Flat", "Public price ($)": "350", "Photo 1 link": "drive.google.com/x", "OK to show photos to parents?": "Yes" },
  { "Vendor ID": id(2), Category: "Kids' activities", "Option name": "Slime station", "Good for (kids or servings, up to)": "12", "Price rule": "Tiered", "Public price ($)": "260", "Extra per kid over the limit ($)": "15" },
]);

async function importBoth(v = VENDORS, o = OPTIONS) {
  const pv = readVendorsCsv(v);
  const po = readOptionsCsv(o);
  const plan = await planImport(db, pv.pros, po.options, [...pv.problems, ...po.problems]);
  return { plan, result: plan.problems.length ? null : await applyImport(db, plan, "ops@example.com") };
}

describe("the price table", () => {
  it("a first import adds the pros and prices; the same file again only updates", async () => {
    const first = await importBoth();
    expect(first.plan.problems).toEqual([]);
    expect(first.plan.pros.add.map((p) => p.sheetId)).toEqual([id(1), id(2)]);
    expect(first.plan.options.add).toHaveLength(3);
    expect(first.result).toEqual({ pros: 2, options: 3 });

    const again = await importBoth();
    expect(again.plan.pros.add).toEqual([]);
    expect(again.plan.pros.update).toHaveLength(2);
    expect(again.plan.options.add).toEqual([]);
    expect(again.plan.options.update).toHaveLength(3);
  });

  it("an added pro is approved by a founder override with the reason, and every change has an audit row", async () => {
    const [v] = await db.select().from(vendors).where(eq(vendors.sheetId, id(1)));
    expect(v.onboardingState).toBe("APPROVED");
    expect(v.serviceArea).toMatchObject({ cities: ["Fremont", "Milpitas"] });
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, v.id), eq(transitions.toState, "APPROVED")));
    expect(t).toMatchObject({ actor: "founder", forced: true, reason: expect.stringMatching(/Pilot pro added in \/ops/) });
    const rows = await db.select().from(opsAudit).where(eq(opsAudit.entityId, v.id));
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["pro_added", "pro_updated"]));
  });

  it("downloading gives back the same rows that were imported", async () => {
    const all = await sheetRows(db);
    const mine = { pros: all.pros.filter((p) => p.sheetId.startsWith(`T${run}`)), options: all.options.filter((o) => o.sheetId.startsWith(`T${run}`)) };
    expect(readVendorsCsv(writeVendorsCsv(mine.pros)).pros).toEqual(readVendorsCsv(VENDORS).pros);
    expect(readOptionsCsv(writeOptionsCsv(mine.options, all.permits, config)).options).toEqual(readOptionsCsv(OPTIONS).options);
  });

  it("the package builder offers the imported prices, and each line traces to a row", async () => {
    const offers = (await loadOffers(db, { includeSample: false })).filter((o) => o.displayName.endsWith(run));
    expect(offers).toHaveLength(3);
    const r = buildPackage(
      {
        zip: "94538",
        date: "2027-02-20",
        kids: 15,
        budget_cents: 80000,
        priorities: { decor: { wish: "must_have" }, activities: { wish: "must_have" } },
        activities: { ranked: [{ name: "Slime making", id: "slime_making", source: "list" }] },
      },
      offers,
      { today: "2027-01-05", config },
    );
    if (r.status !== "ok") throw new Error(r.status);
    const slime = r.lines.find((l) => l.area === "activities")!;
    // Tiered: $260 up to 12 kids, +$15 × 3 = $305.
    expect(slime.hostLineCents).toBe(30500);
    expect(offers.map((o) => o.pkg.id)).toEqual(expect.arrayContaining(r.lines.map((l) => l.pkgId)));
  });

  it("options for a Vendor ID that's nowhere are reported, and nothing is written", async () => {
    const { plan, result } = await importBoth(vendorsCsv([]), optionsCsv([{ "Vendor ID": "NOPE1", Category: "Rentals", "Option name": "Tent", "Price rule": "Flat", "Public price ($)": "300" }]));
    expect(plan.problems[0].message).toMatch(/isn't on the Vendors tab/);
    expect(result).toBeNull();
  });
});

describe("sample pros", () => {
  it("can be opened and changed like any pro, stay sample, and never go into a download", async () => {
    const d = await proDetail(db, "S01");
    expect(d?.sample).toBe(true);
    expect(d!.options.length).toBeGreaterThan(0);
    const original = d!.options[0];
    const changed = { ...original, publicCents: original.publicCents + 100 };
    const plan = await planImport(db, [], [changed]);
    expect(plan.options.update).toHaveLength(1);
    await applyImport(db, plan, "ops@example.com", "ops");
    const after = await proDetail(db, "S01");
    expect(after!.options.find((o) => o.name === original.name)!.publicCents).toBe(original.publicCents + 100);
    const [v] = await db.select({ sample: vendors.sample }).from(vendors).where(eq(vendors.sheetId, "S01"));
    expect(v.sample).toBe(true);
    // Put it back, and check the download leaves sample pros out.
    await applyImport(db, await planImport(db, [], [original]), "ops@example.com", "ops");
    expect((await sheetRows(db)).pros.some((p) => p.sheetId.startsWith("S"))).toBe(false);
  });
});

describe("/ops sign-in", () => {
  it("only an allow-listed email gets in, removing it ends access, and ops and host sessions don't mix", async () => {
    const email = `ops-${run.toLowerCase()}@example.com`;
    const [h] = await db.insert(hosts).values({ email }).returning({ id: hosts.id });
    const env = { OPS_EMAILS: `someone@example.com, ${email.toUpperCase()}` };
    const s = await createOpsSession({ db, clock, config }, h.id);
    expect(await opsUser({ db, clock }, s.token, env)).toBe(email);
    expect(await opsUser({ db, clock }, s.token, { OPS_EMAILS: "someone@example.com" })).toBeNull();
    expect(await hostFromSession({ db, clock }, s.token)).toBeNull();
    const host = await createHostSession({ db, clock, config }, h.id);
    expect(await opsUser({ db, clock }, host.token, env)).toBeNull();
    clock.advanceHours(config.auth.ops_session_hours);
    clock.advanceMinutes(1);
    expect(await opsUser({ db, clock }, s.token, env)).toBeNull();
    const fresh = await createOpsSession({ db, clock, config }, h.id);
    await endOpsSession({ db, clock }, fresh.token);
    expect(await opsUser({ db, clock }, fresh.token, env)).toBeNull();
  });
});
