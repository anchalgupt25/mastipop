// /ops chat logs and approved pros (flow 09, decisions 2026-12-21), end to end on a phone: the founder
// searches a family's chat and a pro's chat by name, opens each, and sees the approved pros by category.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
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
test.afterAll(async () => {
  await sql`delete from vendor_services where vendor_id = ${vendorId}`;
  await sql`update vendors set test_data = true where id = ${vendorId}`;
  await sql.end();
});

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

const noSeriousA11y = async (page: Page) => {
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};

test("founder sees approved pros by category and reads family and pro chats", async ({ page }) => {
  await signIn(page);
  await page.getByLabel("Search by name, email, city or tag").fill(PRO);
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
