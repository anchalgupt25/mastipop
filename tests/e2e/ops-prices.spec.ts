// /ops price table (slice 7a), end to end: founder-only sign-in, add a pro and a price by hand,
// see them in the list and the download. OPS_EMAILS is "ops@example.com" in playwright.config.ts.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const NAME = `E2E Balloon Studio ${Date.now().toString(36)}`;
// Approved pros and chat logs (flow 09, decisions 2026-12-21).
const run = Date.now().toString(36);
const PARENT = `E2E Parent ${run}`;
const PRO = `E2E Chat Decor ${run}`;
let vendorId = "";

test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;

  const [h] = await sql`insert into hosts (name, email) values (${PARENT}, ${`parent-${run}@example.com`}) returning id`;
  const [b] = await sql`insert into bookings (host_id, state) values (${h.id}, 'INTAKE') returning id`;
  const [s] = await sql`insert into intake_sessions (booking_id, host_id) values (${b.id}, ${h.id}) returning id`;
  await sql`insert into messages (thread, direction, channel, body, mode) values
    (${`host:${s.id}`}, 'out', 'web', 'Hi, I am Mia. Who is the party for?', 'log'),
    (${`host:${s.id}`}, 'in', 'web', 'My daughter, turning 3', 'log')`;
  const [v] = await sql`insert into vendors (business_name, contact_name, onboarding_state, categories) values (${PRO}, 'Neha', 'APPROVED', ${["decor"]}) returning id`;
  vendorId = v.id;
  await sql`insert into vendor_services (vendor_id, category, level, tags) values (${v.id}, 'decor', 'premium', ${["style:pastel"]})`;
  await sql`insert into messages (thread, direction, channel, body, mode) values
    (${`vendor:${v.id}`}, 'out', 'web', 'What kind of work do you do?', 'log'),
    (${`vendor:${v.id}`}, 'in', 'web', 'Balloon garlands and backdrops', 'log')`;
});
// Leave the local price table as it was.
test.afterAll(async () => {
  await sql`delete from vendor_services where vendor_id = ${vendorId}`;
  await sql`update vendors set test_data = true where id = ${vendorId}`;
  const vs = await sql`select id from vendors where business_name = ${NAME}`;
  for (const v of vs) {
    // The pro is approved, so a party in another test may have asked them about a job: then hide them instead.
    const [asked] = await sql`select 1 from quote_requests where vendor_id = ${v.id} limit 1`;
    if (asked) {
      await sql`update vendors set removed_at = now(), test_data = true where id = ${v.id}`;
      continue;
    }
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

/** Each test signs in with its own allowed email, so parallel tests don't take each other's codes. */
async function signIn(page: Page, email = "ops@example.com") {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode(email, since));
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
  await expect(page.getByRole("region", { name: /Your rate card/ }).getByRole("link", { name: NAME })).toBeVisible();
  // Pros added here are approved, so they're also in Approved pros, under their category.
  await expect(page.getByRole("region", { name: /Approved pros/ }).getByRole("link", { name: NAME })).toBeVisible();
  const options = await (await page.request.get("/ops/export/options.csv")).text();
  expect(options).toContain(`${NAME},Balloons & decor,Garland and name sign`);
  expect(options).toMatch(/Flat,300,.*,300,270,/);
});

const noSeriousA11y = async (page: Page) => {
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};

test("founder sees approved pros by category and reads family and pro chats", async ({ page }) => {
  await signIn(page, "ops-chats@example.com");
  await page.getByLabel("Find a pro").fill(PRO);
  const row = page.getByRole("row", { name: new RegExp(PRO) });
  await expect(row).toContainText("Premium");
  await expect(row).toContainText("pastel");

  await page.getByRole("link", { name: "Family chats" }).click();
  await page.getByLabel(/Search by parent/).fill(PARENT);
  await page.getByRole("link", { name: PARENT }).click();
  await expect(page.getByText("My daughter, turning 3")).toBeVisible();
  await noSeriousA11y(page);

  await page.getByRole("link", { name: "Pro chats" }).click();
  await page.getByLabel(/Search by pro/).fill(PRO);
  await page.getByRole("link", { name: PRO }).click();
  await expect(page.getByText("Balloon garlands and backdrops")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Job asks (0)" })).toBeVisible();
  await noSeriousA11y(page);
});

test("chat pages need the founder's sign-in", async ({ page }) => {
  await page.goto("/ops/chats/families");
  await expect(page).toHaveURL(/\/ops\/signin/);
});
