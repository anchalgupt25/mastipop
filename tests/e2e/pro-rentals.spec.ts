// Rentals at sign-up (flow 05 step 8b, founder 2026-12-20): extra charges (delivery, setup, a generator for
// outdoor parties), how long a rental covers and when they set up and pick up; then jumper renters are asked
// if they have liability insurance. Never required: "No" carries on. On a 390 px phone.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
// Before each test: every test signs in, and the per-device code limit would stop a long run.
test.beforeEach(async () => {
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

/** A bounce-house renter who has answered everything before the rentals questions, still signing up. */
async function renterAtDetails() {
  // Random, so runs side by side never share a number.
  const tail = String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
  const phone = `+1554${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, display_name, business_name, bio, story, experience, motivations, events_done, city, home_zip, categories,
                         phone, phone_verified_at, email, email_verified_at, contact_email, legal_name, service_area, travel_fee_rule, weekends,
                         age_confirmed_at, contact_channel, job_alerts_ok_at, zelle, onboarding_state, source_choice, onboarding_flags)
    values (${`Rental Pro ${tail}`}, 'Ravi', 'Ravi Jumpers', 'Bounce houses and tents.', 'I love seeing kids jump.', '3_10', ${["more_bookings"]}, ${["kids_birthdays"]},
            'San Jose', '95123', ${["rentals"]}, ${phone}, now(), ${`rent${tail}@example.com`}, now(), ${`rent${tail}@example.com`}, ${`Ravi ${tail}`},
            ${sql.json({ cities: ["San Jose"] })}, ${sql.json({ free_cities: ["San Jose"] })}, ${sql.json({ sat: true, sun: true })},
            now(), 'sms', now(), ${phone}, 'PROFILE_DRAFT', 'together',
            ${sql.json({ categories_ok: true, "specialties_ok:rentals": true, profile_ok: true, prices_done: true, photos_skipped: true, no_website: true, ratecard_together: true })})
    returning id`;
  await sql`insert into vendor_sources (vendor_id, kind, url_or_file, status) values (${v.id}, 'instagram', ${`https://www.instagram.com/ravi.jumpers${tail}`}, 'not_needed')`;
  const [s] = await sql`insert into vendor_services (vendor_id, category, subtype, specialties) values (${v.id}, 'rental', 'rentals', ${["bounce_houses"]}) returning id`;
  await sql`insert into vendor_packages (service_id, name, price_rule, base_cents, public_price_cents, confirmed_at) values (${s.id}, 'Bounce house 13x13', 'flat', 20000, 20000, now())`;
  return { id: v.id as string, phone };
}

async function signIn(page: Page, phone: string) {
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

const answer = (page: Page) => page.getByRole("region", { name: "Your answer" });

test("a renter gives delivery, setup, generator and hours, then says they have no insurance", async ({ page }) => {
  const v = await renterAtDetails();
  await signIn(page, v.phone);
  const a = answer(page);
  await expect(a.getByText("A generator, for outdoor parties with no power")).toBeVisible();
  await a.getByRole("group", { name: "Delivery to the venue" }).getByRole("button", { name: "Extra fee" }).click();
  await a.getByLabel("Delivery fee ($)").fill("30");
  await a.getByRole("group", { name: "Setup and takedown" }).getByRole("button", { name: "Included" }).click();
  await a.getByRole("group", { name: /generator/ }).getByRole("button", { name: "Extra fee" }).click();
  await a.getByLabel("Generator fee ($)").fill("75");
  await a.getByRole("button", { name: "A set number of hours" }).click();
  await a.getByLabel("Hours included").fill("4");
  await a.getByLabel(/Each extra hour/).fill("40");
  await a.getByRole("button", { name: "The day before works too" }).click();
  await a.getByRole("button", { name: "Right after the party" }).click();
  await a.getByLabel(/Any other charges/).fill("Cleaning fee $25 if it rains");
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await a.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Delivery \$30, setup included, generator \$75, a rental covers 4 hours, \$40 per extra hour/)).toBeVisible();
  const [row] = await sql`select category_answers from vendors where id = ${v.id}`;
  expect(row.category_answers.rental_details).toEqual({
    delivery: "fee", delivery_fee_cents: 3000, setup: "included", generator: "fee", generator_fee_cents: 7500,
    hours_included: 4, extra_hour_cents: 4000, setup_timing: "day_before_ok", pickup_timing: "after_party", other_charges: "Cleaning fee $25 if it rains",
  });

  await expect(answer(page).getByRole("group", { name: "Liability insurance for your jumpers?" })).toBeVisible();
  await answer(page).getByRole("button", { name: "No insurance" }).click();
  await answer(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("No insurance for my jumpers.")).toBeVisible();
  const [after] = await sql`select category_answers from vendors where id = ${v.id}`;
  expect(after.category_answers.has_jumper_insurance).toBe(false);
});

test("a renter with insurance can save without the certificate", async ({ page }) => {
  const v = await renterAtDetails();
  await sql`update vendors set category_answers = ${sql.json({ rental_details: { delivery: "included", setup: "included", generator: "none", hours_included: null, setup_timing: "party_day", pickup_timing: "next_day" } })} where id = ${v.id}`;
  await signIn(page, v.phone);
  await answer(page).getByRole("button", { name: "Yes, they're insured" }).click();
  await expect(answer(page).getByLabel(/Add your certificate/)).toBeVisible();
  await answer(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Yes, my jumpers are insured.")).toBeVisible();
  const [row] = await sql`select category_answers from vendors where id = ${v.id}`;
  expect(row.category_answers.has_jumper_insurance).toBe(true);
});
