// My profile end to end (flow 05 "My profile", founder 2026-12-14): an approved pro changes their bio and a
// price on a phone; both wait, and clients keep the approved profile. The founder approves the bio and
// doesn't approve the price, with a note; the pro sees both answers. Messages are read from the log.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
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

async function opsSignIn(page: Page) {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill("ops-review@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode("ops-review@example.com", since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Approved pros/ })).toBeVisible();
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

test("an approved pro's changes wait for the founder; Approve puts one live, Not approved tells them why", async ({ page, browser }) => {
  const tail = String(Date.now()).slice(-7);
  const phone = `+1556${tail}`;
  const name = `Profile Pro ${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, display_name, business_name, bio, city, categories, phone, phone_verified_at, email, email_verified_at, contact_channel, job_alerts_ok_at,
                         onboarding_state, submitted_at, legal_name, service_area, weekends, travel_fee_rule, onboarding_flags)
    values (${name}, 'Asha', 'Slime Lab', 'Slime parties for little scientists.', 'Fremont', ${["activities"]}, ${phone}, now(), ${`profile-pro-${tail}@example.com`}, now(), 'sms', now(),
            'APPROVED', now(), ${name}, ${sql.json({ cities: ["Fremont"] })}, ${sql.json({ sat: true, sun: true })}, ${sql.json({ fee_outside_cents: 0 })},
            ${sql.json({ categories_ok: true, "specialties_ok:activities": true, prices_done: true })})
    returning id`;
  const [s] = await sql`
    insert into vendor_services (vendor_id, category, subtype, specialties, activity_ages, venue_needs)
    values (${v.id}, 'activity', 'activities', ${["slime"]}, ${sql.json({ slime: { safe_min: 4, best_min: 5, best_max: 9 } })}, ${sql.json({ kids_seating: "venue_provides" })})
    returning id`;
  await sql`insert into vendor_packages (service_id, name, price_rule, base_cents, cap_kids, public_price_cents, confirmed_at) values (${s.id}, 'Slime party', 'flat', 30000, 15, 30000, now())`;

  // Pro, on a phone: My profile from the app's header.
  await proSignIn(page, phone);
  await page.getByRole("link", { name: "My profile" }).first().click();
  await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();
  await expect(page.getByText(/You're live\. A change waits for a quick check/)).toBeVisible();

  await page.getByRole("button", { name: "Change about you" }).click();
  await page.getByLabel("About you", { exact: true }).fill("Slime and science parties for curious kids.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Thanks. The MastiPop team will check this change before clients see it.")).toBeVisible();
  const waiting = page.locator("section", { has: page.getByRole("heading", { name: /Waiting for review/ }) });
  await expect(waiting).toContainText("Slime and science parties for curious kids.");
  await expect(waiting).toContainText("Clients see: Slime parties for little scientists.");

  await page.getByRole("button", { name: "Change Slime party" }).click();
  await page.getByLabel("Price ($)").fill("450");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for review (2)" })).toBeVisible();
  // The live price is untouched until the founder says so.
  const [live] = await sql`select base_cents from vendor_packages where service_id = ${s.id}`;
  expect(live.base_cents).toBe(30000);
  const [b] = await sql`select bio from vendors where id = ${v.id}`;
  expect(b.bio).toBe("Slime parties for little scientists.");

  // Phone checks: 44 px targets, no sideways scroll, no serious accessibility problems.
  for (const btn of await page.getByRole("button").all()) {
    if (await btn.isVisible()) expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);

  // The founder got one email (to the review alert inbox), and the board says there's something to check.
  const mails = await sql`select body from messages where template = 'pro_changed' and to_address = 'ops@example.com' and body like ${`%${v.id}%`}`;
  expect(mails).toHaveLength(1);
  const founder = await (await browser.newContext()).newPage();
  await opsSignIn(founder);
  await founder.goto("/ops/review");
  await expect(founder.getByRole("row", { name: new RegExp(name) })).toContainText("2 to check");
  await founder.goto(`/ops/review/${v.id}`);
  const changes = founder.locator("section", { has: founder.getByRole("heading", { name: /Changes waiting/ }) });
  await expect(changes).toContainText("Slime and science parties for curious kids.");
  await founder.getByRole("button", { name: "Approve: About you" }).click();
  await expect(founder.getByText("Approved: About you. Clients see it now.")).toBeVisible();
  await founder.getByRole("button", { name: "Not approved: Price: Slime party" }).click();
  await founder.getByLabel("Note to the pro: why not").fill("That's above your public rate card. Let's talk first.");
  await founder.getByRole("button", { name: "Send", exact: true }).click();
  await expect(founder.getByText("Not approved: Price: Slime party. The pro sees your note.")).toBeVisible();

  const [after] = await sql`select bio from vendors where id = ${v.id}`;
  expect(after.bio).toBe("Slime and science parties for curious kids.");
  const [price] = await sql`select base_cents, confirmed_at from vendor_packages where service_id = ${s.id}`;
  expect(price.base_cents).toBe(30000);
  expect(price.confirmed_at).not.toBeNull();

  // Pro: sees both answers, and nothing is waiting.
  await page.reload();
  const team = page.locator("section", { has: page.getByRole("heading", { name: "From the team" }) });
  await expect(team).toContainText("Approved");
  await expect(team).toContainText("That's above your public rate card. Let's talk first.");
  await expect(page.getByRole("heading", { name: /Waiting for review/ })).toHaveCount(0);
  await expect(page.getByText("Slime and science parties for curious kids.")).toBeVisible();
});

test("a pro still signing up saves changes straight away, and cancels nothing", async ({ page }) => {
  const tail = String(Date.now()).slice(-7);
  const phone = `+1556${tail}`;
  await sql`
    insert into vendors (contact_name, display_name, city, categories, phone, phone_verified_at, email, email_verified_at, onboarding_state)
    values (${`Draft Pro ${tail}`}, 'Meera', 'Fremont', ${["decor"]}, ${phone}, now(), ${`draft-pro-${tail}@example.com`}, now(), 'PROFILE_DRAFT')`;
  await proSignIn(page, phone);
  await page.goto("/pro/profile");
  await expect(page.getByText("Changes save right away.")).toBeVisible();
  await page.getByRole("button", { name: "Change name clients see" }).click();
  await page.getByLabel("Name clients see").fill("Meera's Balloons");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Meera's Balloons")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Waiting for review/ })).toHaveCount(0);
});
