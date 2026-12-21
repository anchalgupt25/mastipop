// Flow 09, Pros and prices (decisions 2026-12-21): every approved pro, from the app or added in
// /ops, one row per category, with the founder's level and tags; not removed, declined or test pros.
import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { transitions, vendorPackages, vendorServices, vendors } from "@/db/schema";
import { listApprovedPros } from "@/ops/approved-pros";
import { groupByCategory, matchesPro } from "@/ops/approved-pros-view";
import { testDb } from "./db";

const { db, close } = testDb();
const run = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
const made: string[] = [];

afterAll(async () => {
  if (made.length) {
    const svc = await db.select({ id: vendorServices.id }).from(vendorServices).where(inArray(vendorServices.vendorId, made));
    if (svc.length) await db.delete(vendorPackages).where(inArray(vendorPackages.serviceId, svc.map((s) => s.id)));
    await db.delete(vendorServices).where(inArray(vendorServices.vendorId, made));
    await db.delete(vendors).where(inArray(vendors.id, made));
  }
  await close();
});

async function pro(name: string, extra: Partial<typeof vendors.$inferInsert>, services: { category: "decor" | "cake" | "activity"; level?: "premium" | "standard" | "budget" | "trial"; tags?: string[] }[]) {
  const [v] = await db
    .insert(vendors)
    .values({ businessName: `${name} ${run}`, contactName: name, email: `${name.toLowerCase().replace(/\W/g, "")}-${run}@example.com`, city: "Fremont", categories: services.map((s) => s.category), ...extra })
    .returning({ id: vendors.id });
  made.push(v.id);
  for (const s of services) {
    const [row] = await db.insert(vendorServices).values({ vendorId: v.id, category: s.category, level: s.level, tags: s.tags ?? [] }).returning({ id: vendorServices.id });
    await db.insert(vendorPackages).values({ serviceId: row.id, name: "Setup", priceRule: "flat", baseCents: 30000, publicPriceCents: 30000 });
  }
  return v.id;
}

const mine = async () => (await listApprovedPros(db)).filter((r) => r.name.endsWith(run));

describe("approved pros by category", () => {
  it("lists approved and active pros, one row per category, and leaves out the rest", async () => {
    const both = await pro("Asha Decor", { onboardingState: "APPROVED" }, [
      { category: "decor", level: "premium", tags: ["style:pastel", "note:on time"] },
      { category: "cake", level: "trial" },
    ]);
    await db.insert(transitions).values({ entity: "vendor", entityId: both, fromState: "IN_REVIEW", toState: "APPROVED", actor: "founder", at: new Date("2026-12-15T18:00:00Z") });
    await pro("Bina Fun", { onboardingState: "ACTIVE" }, [{ category: "activity" }]);
    await pro("Sheet Pro", { onboardingState: "APPROVED", sheetId: `T${run}`.slice(0, 20) }, [{ category: "decor", level: "standard" }]);
    await pro("In Review", { onboardingState: "IN_REVIEW" }, [{ category: "decor" }]);
    await pro("Declined", { onboardingState: "DECLINED" }, [{ category: "decor" }]);
    await pro("Removed", { onboardingState: "APPROVED", removedAt: new Date() }, [{ category: "decor" }]);
    await pro("Test Pro", { onboardingState: "APPROVED", testData: true }, [{ category: "decor" }]);
    await pro("Sample Pro", { onboardingState: "APPROVED", sample: true }, [{ category: "decor" }]);

    const rows = await mine();
    expect(rows.map((r) => `${r.contactName}/${r.category}`).sort()).toEqual(["Asha Decor/cake", "Asha Decor/decor", "Bina Fun/activity", "Sheet Pro/decor"]);

    const asha = rows.find((r) => r.contactName === "Asha Decor" && r.category === "decor")!;
    expect(asha).toMatchObject({ level: "premium", tags: ["style:pastel", "note:on time"], prices: 1, joined: "app", areas: "Fremont" });
    expect(asha.approvedAt?.toISOString()).toBe("2026-12-15T18:00:00.000Z");
    expect(rows.find((r) => r.contactName === "Sheet Pro")!.joined).toBe("ops");

    expect((await listApprovedPros(db, { includeSample: true })).some((r) => r.contactName === "Sample Pro" && r.name.endsWith(run))).toBe(true);
  });

  it("groups by category in sign-up order, Premium first, and searches name, email and tags", () => {
    const row = (name: string, category: string, level: string | null, tags: string[] = []) => ({ name, category, level, tags, contactName: null, email: `${name}@example.com`, areas: "San Jose" });
    const groups = groupByCategory([row("Zed", "decor", "budget"), row("Amy", "cake", null), row("Bo", "decor", "premium"), row("Cy", "decor", null)]);
    expect(groups.map((g) => [g.label, g.pros.map((p) => p.name)])).toEqual([
      ["Decor", ["Bo", "Zed", "Cy"]],
      ["Cake", ["Amy"]],
    ]);
    expect(matchesPro(row("Bo", "decor", null, ["style:Floral"]), "floral")).toBe(true);
    expect(matchesPro(row("Bo", "decor", null), "BO@EXAMPLE")).toBe(true);
    expect(matchesPro(row("Bo", "decor", null), "style")).toBe(false);
  });
});
