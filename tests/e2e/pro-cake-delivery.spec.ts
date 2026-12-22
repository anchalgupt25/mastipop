// Cake delivery at sign-up (flow 05 step 8b, founder 2026-12-15): after the permit, a baker is asked if they
// deliver to the party venue (MastiPop prefers it); if yes, MastiPop's fees are filled in ($10 in their city,
// $20 elsewhere in the Bay Area, from config) and they may change them. On a 390 px phone.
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

/** A home baker who has answered everything up to the permit (none), still signing up. */
async function bakerAtDelivery() {
  const tail = String(Date.now()).slice(-7);
  const phone = `+1553${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, display_name, business_name, bio, story, experience, motivations, events_done, city, home_zip, categories,
                         phone, phone_verified_at, email, email_verified_at, contact_email, legal_name, service_area, travel_fee_rule, weekends,
                         age_confirmed_at, contact_channel, job_alerts_ok_at, zelle, baker_permit, onboarding_state, source_choice, onboarding_flags)
    values (${`Cake Pro ${tail}`}, 'Priya', 'Priya Bakes', 'Theme cakes for little ones.', 'I love baking birthday cakes.', '3_10', ${["more_bookings"]}, ${["kids_birthdays"]},
            'Fremont', '94538', ${["cakes"]}, ${phone}, now(), ${`cake${tail}@example.com`}, now(), ${`cake${tail}@example.com`}, ${`Priya ${tail}`},
            ${sql.json({ cities: ["Fremont"] })}, ${sql.json({ free_cities: ["Fremont"] })}, ${sql.json({ sat: true, sun: true })},
            now(), 'sms', now(), ${phone}, 'none', 'PROFILE_DRAFT', 'together',
            ${sql.json({ categories_ok: true, "specialties_ok:cakes": true, profile_ok: true, prices_done: true, photos_skipped: true, no_website: true, ratecard_together: true })})
    returning id`;
  await sql`insert into vendor_sources (vendor_id, kind, url_or_file, status) values (${v.id}, 'instagram', ${`https://www.instagram.com/priya.bakes${tail}`}, 'not_needed')`;
  const [s] = await sql`insert into vendor_services (vendor_id, category, subtype, specialties) values (${v.id}, 'cake', 'cakes', ${["theme_cakes"]}) returning id`;
  await sql`insert into vendor_packages (service_id, name, price_rule, base_cents, public_price_cents, confirmed_at) values (${s.id}, 'Theme cake, 2 kg', 'flat', 9000, 9000, now())`;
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

test("a baker who delivers keeps MastiPop's suggested fees or changes them", async ({ page }) => {
  const v = await bakerAtDelivery();
  await signIn(page, v.phone);
  await expect(answer(page).getByText("MastiPop prefers pros who can deliver the cake to the party venue")).toBeVisible();
  await answer(page).getByRole("button", { name: "Yes, I deliver" }).click();
  await expect(answer(page).getByText("MastiPop recommends $10 in Fremont and $20 to other Bay Area cities.")).toBeVisible();
  await expect(answer(page).getByLabel("Delivery in Fremont ($)")).toHaveValue("10");
  await expect(answer(page).getByLabel("Other Bay Area cities ($)")).toHaveValue("20");
  await answer(page).getByLabel("Other Bay Area cities ($)").fill("25");
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await answer(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("I deliver: $10 in Fremont, $25 elsewhere in the Bay Area.")).toBeVisible();
  const [row] = await sql`select category_answers from vendors where id = ${v.id}`;
  expect(row.category_answers.cake_delivery).toEqual({ delivers_to_venue: true, same_city_fee_cents: 1000, bay_area_fee_cents: 2500 });
});

test("a baker can say pickup only and carry on", async ({ page }) => {
  const v = await bakerAtDelivery();
  await signIn(page, v.phone);
  await answer(page).getByRole("button", { name: "Pickup only" }).click();
  await expect(answer(page).getByLabel("Delivery in Fremont ($)")).toHaveCount(0);
  await answer(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Pickup only, no delivery.")).toBeVisible();
  const [row] = await sql`select category_answers from vendors where id = ${v.id}`;
  expect(row.category_answers.cake_delivery).toEqual({ delivers_to_venue: false });
});
