// Flow 10 part 4 on a phone: decor quoted in two sizes, the full set picked (founder 2026-12-15); a
// quiet "Feels like a lot?" keeps it simpler for exactly the difference; photography is an add-on, off.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function line(over: Record<string, unknown>) {
  return {
    sample: false,
    vendorId: randomUUID(),
    displayName: "Test pro",
    pkgId: randomUUID(),
    includes: null,
    priceWords: "",
    where: null,
    travelFeeCents: 0,
    paidDirect: false,
    why: [],
    mustHave: false,
    fit: 0,
    ...over,
  };
}

test("the family picks a decor size and can add photography", async ({ page }) => {
  await page.goto("/");
  const date = inDays(40);
  const brief = { zip: "94538", occasion: "birthday", date, kids: 15, adults: 20, child: { names: ["Mira"] }, priorities: { decor: { wish: "must_have" } }, budget_firm: false };
  const [h] = await sql`insert into hosts (email) values (${`sizes-${Date.now()}@example.com`}) returning id`;
  const [b] = await sql`insert into bookings (host_id, brief, zip, party_date, kids, intake_completed_at, state) values (${h.id}, ${sql.json(brief)}, '94538', ${date}, 15, now(), 'PACKAGE_SHOWN') returning id`;
  const [s] = await sql`insert into intake_sessions (booking_id, host_id) values (${b.id}, ${h.id}) returning id`;
  const decor = line({
    area: "decor",
    label: "Decor",
    name: "Decor made from your picture",
    includes: "What our pro will change: pastel balloons instead of gold",
    why: ["Our pro says it will look close to your picture, with a few changes"],
    mustHave: true,
    quote: { requestId: randomUUID(), photoId: randomUUID(), answer: "with_changes", closeness: "close", changes: "pastel balloons instead of gold" },
    sizes: [
      { key: "backdrop_cents", label: "Backdrop and cake stand", quoteCents: 30000, hostLineCents: 30000, vendorOfferCents: 27000, ourPick: false },
      { key: "full_cents", label: "Backdrop, cake stand, welcome board and small arch", quoteCents: 55000, hostLineCents: 55000, vendorOfferCents: 49500, ourPick: true },
    ],
    size: "full_cents",
    quoteCents: 55000,
    hostLineCents: 55000,
    vendorOfferCents: 49500,
  });
  const photo = line({ area: "photography", label: "Photography", name: "2-hour party coverage", quoteCents: 40000, hostLineCents: 40000, vendorOfferCents: 36000, addOn: true, why: ["Your decor and setup will look beautiful. They deserve to be captured well."] });
  await sql`insert into package_snapshots (booking_id, version, lines, alternatives, left_out, total_cents, collected_by_mastipop_cents, paid_direct_cents, fee_cents, budget_cents, budget_firm, add_ons)
            values (${b.id}, 1, ${sql.json([decor])}, ${sql.json({})}, ${sql.json([])}, 55000, 55000, 0, 0, null, false, ${sql.json([photo])})`;
  await page.context().addCookies([{ name: "mp_intake", value: s.id, url: "http://localhost:3100" }]);

  await page.goto("/plan/package");
  await expect(page.getByRole("heading", { name: "Made for Mira" })).toBeVisible();
  await expect(page.getByText("What our pro will change: pastel balloons instead of gold")).toBeVisible();
  // The full set comes picked; the date can be held straight away.
  await expect(page.getByText("Backdrop, cake stand, welcome board and small arch")).toBeVisible();
  await expect(page.locator(".pkg-sum dd")).toHaveText("$550");
  await expect(page.getByRole("button", { name: /Hold my date/ })).toBeEnabled();
  await expect(page.getByText("Pick a decor size above to hold your date.")).toHaveCount(0);
  // Photography is offered, switched off.
  const addOn = page.getByRole("region", { name: "Add photography" });
  await expect(addOn).toContainText("They deserve to be captured well.");
  await expect(page.locator(".pkg-row", { hasText: "Photography" })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/package-sizes.png`, fullPage: true });

  // A little hesitation: keep it simpler, for exactly the difference between the pro's two prices.
  await page.getByRole("button", { name: "Feels like a lot?" }).click();
  await expect(page.getByText("skip the welcome board and arch. That's $250 less.")).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/package-simpler.png`, fullPage: true });
  await page.getByRole("button", { name: "Keep it simpler · $300" }).click();
  await expect(page.getByText("Backdrop and cake stand", { exact: true })).toBeVisible();
  await expect(page.locator(".pkg-sum dd")).toHaveText("$300");
  await page.getByRole("button", { name: "Add the welcome board and arch back · $250 more" }).click();
  await expect(page.locator(".pkg-sum dd")).toHaveText("$550");

  await addOn.getByRole("button", { name: "Add photography · $400" }).click();
  await expect(page.locator(".pkg-row", { hasText: "Photography" })).toContainText("$400");
  await expect(page.locator(".pkg-sum dd")).toHaveText("$950");
  await expect(page.getByRole("region", { name: "Add photography" })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/package-sizes-picked.png`, fullPage: true });
  await page.getByRole("button", { name: "Take photography out" }).click();
  await expect(page.locator(".pkg-sum dd")).toHaveText("$550");

  const events = await sql`select event from funnel_events where booking_id = ${b.id} and event in ('decor_size_pick', 'photography_addon_toggle') order by at`;
  expect(events.map((e) => e.event)).toEqual(["decor_size_pick", "decor_size_pick", "photography_addon_toggle", "photography_addon_toggle"]);
});
