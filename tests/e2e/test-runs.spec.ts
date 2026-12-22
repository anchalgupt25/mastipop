// Test runs before launch (decisions 2026-12-22): the private tester link opens planning and labels it,
// a wrong code goes home, and the founder sees the Test tag and cancels a test run from /ops.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});
const SHOTS = process.env.SHOT_DIR;

async function latestCode(email: string, since: Date) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select subject from messages where to_address = ${email} and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (row) return String(row.subject).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

async function opsSignIn(page: Page) {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill("ops-tests@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode("ops-tests@example.com", since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/ops$/);
}

test("the tester link opens planning as a test run; a wrong code goes home", async ({ page }) => {
  await page.goto("/t/not-a-real-tester-code-123");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/t/e2e-tester-code-0123456789");
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("complementary", { name: "Test run" })).toHaveText("Test run. Nothing is booked or charged, and we tell the pros it's a test.");
  await expect(page.getByText("First: is your venue booked?")).toBeVisible();
  // The party started here is marked as a test run.
  await expect.poll(async () => (await page.context().cookies()).find((c) => c.name === "mp_intake")?.value).toBeTruthy();
  const intake = (await page.context().cookies()).find((c) => c.name === "mp_intake")!.value;
  const [b] = await sql`select b.test_run from intake_sessions s join bookings b on b.id = s.booking_id where s.id = ${intake}`;
  expect(b.test_run).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/test-run-plan.png` });
});

test("the founder sees a test run tagged and cancels it; the count leaves it out", async ({ page }) => {
  const ref = `T${Date.now().toString().slice(-6)}`;
  const [b] = await sql`insert into bookings (state, ref, zip, party_date, test_run, review_due_at) values ('PACKAGE_REVIEW', ${ref}, '94538', '2027-03-06', true, now() + interval '1 day') returning id`;
  await opsSignIn(page);
  await page.goto("/ops/bookings");
  const card = page.locator("section", { has: page.getByRole("heading", { name: new RegExp(ref) }) });
  await expect(card.getByText("Test", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/test runs?/);
  if (SHOTS) await card.screenshot({ path: `${SHOTS}/test-run-ops.png` });
  await card.getByRole("button", { name: "Cancel test run" }).click();
  await expect(card.getByText(/Cancel this test run\?/)).toBeVisible();
  await card.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Test run #${ref} cancelled.` })).toBeVisible();
  await expect(page.getByRole("heading", { name: new RegExp(ref) })).toHaveCount(0);
  const [after] = await sql`select state from bookings where id = ${b.id}`;
  expect(after.state).toBe("CANCELLED");
});
