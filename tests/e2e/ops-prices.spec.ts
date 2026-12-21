// /ops price table (slice 7a), end to end: founder-only sign-in, add a pro and a price by hand,
// see them in the list and the download. OPS_EMAILS is "ops@example.com" in playwright.config.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const NAME = `E2E Balloon Studio ${Date.now().toString(36)}`;

test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});
// Leave the local price table as it was.
test.afterAll(async () => {
  const vs = await sql`select id from vendors where business_name = ${NAME}`;
  for (const v of vs) {
    await sql`delete from vendor_sources where vendor_id = ${v.id}`;
    await sql`delete from vendor_services where vendor_id = ${v.id}`;
    await sql`delete from vendors where id = ${v.id}`;
  }
  await sql.end();
});

/** The newest code sent after `since` (the messages log keeps every earlier one). */
async function latestCode(email: string, since: Date) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select subject from messages where to_address = ${email} and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (row) return String(row.subject).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

async function signIn(page: Page) {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill("ops@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode("ops@example.com", since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Approved pros/ })).toBeVisible();
}

test("ops needs the founder's sign-in; an email not on the list gets no code", async ({ page }) => {
  await page.goto("/ops");
  await expect(page).toHaveURL(/\/ops\/signin$/);
  await page.getByLabel("Email").fill("stranger@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText("If stranger@example.com can use ops, a code is on its way.")).toBeVisible();
  const [row] = await sql`select count(*)::int as n from messages where to_address = 'stranger@example.com'`;
  expect(row.n).toBe(0);
  const res = await page.request.get("/ops/export/vendors.csv");
  expect(res.status()).toBe(401);
});

test("the founder adds a pro and a price by hand, and both show in the list and the download", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Add a pro" }).click();
  await page.getByLabel("Business name").fill(NAME);
  await page.getByLabel("Email").fill(`e2e-${Date.now()}@example.com`);
  await page.getByLabel("Areas served (cities or ZIPs)").fill("Fremont, Milpitas");
  await page.getByLabel("Travel or delivery fee").fill("Free in Fremont, $20 outside");
  await page.getByRole("button", { name: "Add pro" }).click();
  await expect(page.getByRole("heading", { name: "Price options (0)" })).toBeVisible();

  // A price that breaks a rule is explained, not saved.
  await page.getByRole("button", { name: "Add a price" }).click();
  await page.getByLabel("Option name").fill("Garland and name sign");
  await page.getByLabel("Price rule").selectOption("Tiered");
  await page.getByLabel(/^Public price/).fill("300");
  await page.getByRole("button", { name: "Add price" }).click();
  await expect(page.locator(".ops-problems")).toContainText(/how many kids/i);
  await page.getByLabel("Price rule").selectOption("Flat");
  await page.getByRole("button", { name: "Add price" }).click();
  await expect(page.getByRole("heading", { name: "Price options (1)" })).toBeVisible();
  await expect(page.getByText("Balloons & decor · Flat · $300")).toBeVisible();

  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.getByRole("link", { name: "← All pros" }).click();
  await expect(page.getByRole("link", { name: NAME })).toBeVisible();
  const options = await (await page.request.get("/ops/export/options.csv")).text();
  expect(options).toContain(`${NAME},Balloons & decor,Garland and name sign`);
  expect(options).toMatch(/Flat,300,.*,300,270,/);
});
