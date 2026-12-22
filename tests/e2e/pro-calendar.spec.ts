// My jobs and Calendar end to end (flow 11), on a phone: a pro sees a booked party (city and pay, no
// family details), marks an afternoon busy, and gets a private feed of their jobs for their calendar.
// Google Calendar has no keys in e2e, so the screen says it's coming; the Google flow is tested with a fake Google.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.beforeAll(async () => {
  await sql`delete from vendor_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});

async function latestCode(to: string, since: Date) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select body, subject from messages where to_address = ${to} and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (row) return String(row.subject ?? row.body).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

async function proSignIn(page: Page, phone: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto("/pro/signin");
  // Sign-in is by email while texts are off (auth.vendor_signin_by_text).
  const [{ email }] = await sql`select email from vendors where phone = ${phone}`;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill(await latestCode(email, since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/pro$/);
}

/** A Los Angeles date `days` from today, as YYYY-MM-DD. */
function laDate(days: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(Date.now() + days * 86_400_000));
}
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

async function phoneChecks(page: Page) {
  for (const b of await page.locator("main button:visible, main a.primary:visible").all()) {
    const box = await b.boundingBox();
    expect(box!.height, await b.innerText()).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);
}

test("a pro sees their jobs, marks an afternoon busy, and gets a private feed of their jobs", async ({ page }) => {
  const tail = String(Date.now()).slice(-7);
  const phone = `+1554${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, display_name, city, categories, phone, phone_verified_at, email, email_verified_at, contact_channel, onboarding_state, submitted_at)
    values (${`Calendar Pro ${tail}`}, 'Asha', 'Fremont', ${["activities"]}, ${phone}, now(), ${`cal-pro-${tail}@example.com`}, now(), 'sms', 'ACTIVE', now())
    returning id`;
  const partyDay = laDate(12);
  const [h] = await sql`insert into hosts (email) values (${`cal-host-${tail}@example.com`}) returning id`;
  const [b] = await sql`
    insert into bookings (host_id, zip, party_date, time_of_day, occasion, kids, theme, budget_cents, state)
    values (${h.id}, '94538', ${partyDay}, 'afternoon', 'birthday', 15, 'Space', 150000, 'BOOKED') returning id`;
  await sql`insert into jobs (booking_id, category, vendor_id, name, host_line_cents, vendor_offer_cents, state) values (${b.id}, 'activities', ${v.id}, 'Slime party', 30000, 30000, 'BOOKED')`;

  await proSignIn(page, phone);

  // My jobs: the booked party, with city and pay; nothing about the family.
  await page.getByRole("link", { name: "My jobs" }).click();
  await expect(page.getByRole("heading", { name: "My jobs" })).toBeVisible();
  const card = page.locator("li.job-card").first();
  await expect(card).toContainText("Booked");
  await expect(card).toContainText("Birthday in Fremont");
  await expect(card).toContainText("Slime party");
  await expect(card).toContainText("$300");
  await expect(page.locator("main:visible")).not.toContainText(/example\.com|\$1,500/);
  await phoneChecks(page);

  // Calendar: the job's day is marked; mark another day's afternoon busy.
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `${longDay(partyDay)}: MastiPop job: Booked` })).toBeVisible();
  await expect(page.getByText("Connecting Google Calendar is coming soon.")).toBeVisible();
  const busyDay = laDate(5);
  await page.getByRole("button", { name: `${longDay(busyDay)}: free` }).click();
  await page.getByRole("checkbox", { name: "Afternoon" }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(`${longDay(busyDay)}: busy in the afternoon. Saved.`);
  await expect(page.getByRole("button", { name: `${longDay(busyDay)}: you marked busy in the afternoon` })).toBeVisible();
  const rows = await sql`select day::text as day, source, parts from vendor_calendar where vendor_id = ${v.id}`;
  expect(rows).toEqual([{ day: busyDay, source: "app", parts: ["afternoon"] }]);
  await phoneChecks(page);

  // The private feed: a link that a calendar app can read, with the booked party in it.
  await page.getByRole("button", { name: "Make my link" }).click();
  const link = page.getByLabel("Your link");
  await expect(link).toHaveValue(/\/pro\/calendar\/feed\/[A-Za-z0-9_-]+\.ics$/);
  const path = new URL(await link.inputValue()).pathname;
  const res = await page.request.get(path);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/calendar");
  const ics = (await res.text()).replace(/\r\n /g, "");
  expect(ics).toContain("SUMMARY:MastiPop birthday\\, Slime party");
  expect(ics).toContain("STATUS:CONFIRMED");
  expect(ics).not.toMatch(/example\.com|150000/);
  await expect(page.getByRole("link", { name: "Add to Google Calendar" })).toHaveAttribute("href", /calendar\.google\.com\/calendar\/r\?cid=webcal/);

  // Stop the link: the calendar app gets nothing more.
  await page.getByRole("button", { name: "Stop the link" }).click();
  await expect(page.getByText("Your link is stopped.")).toBeVisible();
  expect((await page.request.get(path)).status()).toBe(404);
});

test("signed out, My jobs and Calendar ask to sign in", async ({ page }) => {
  await page.goto("/pro/jobs");
  await expect(page.getByText("Sign in to see your jobs.")).toBeVisible();
  await page.goto("/pro/calendar");
  await expect(page.getByText("Sign in to mark the days you're busy.")).toBeVisible();
  expect((await page.request.get("/pro/calendar/feed/not-a-real-token-at-all-123.ics")).status()).toBe(404);
  const start = await page.request.get("/pro/calendar/google/start", { maxRedirects: 0 });
  expect(start.status()).toBe(303);
  expect(start.headers().location).toMatch(/\/pro\/signin$/);
});
