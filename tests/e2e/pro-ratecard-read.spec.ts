// Mia reads a rentals pro's rate card or flyer into draft prices (flow 05 step 6, founder 2026-12-20).
// With the scripted Mia (no API calls) any file reads as the same list: three clear lines, one she can't
// read clearly. Nothing is confirmed until the pro taps Confirm. On a 390 px phone.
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

/** A rentals pro at the prices step (step 6), nothing priced yet. */
async function renterAtPrices() {
  const tail = String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
  const phone = `+1556${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, display_name, business_name, bio, story, experience, motivations, events_done, city, home_zip, categories,
                         phone, phone_verified_at, email, email_verified_at, contact_email, onboarding_state, source_choice, onboarding_flags)
    values (${`Rental Pro ${tail}`}, 'Ravi', 'Ravi Jumpers', 'Bounce houses and tents.', 'I love seeing kids jump.', '3_10', ${["more_bookings"]}, ${["kids_birthdays"]},
            'San Jose', '95123', ${["rentals"]}, ${phone}, now(), ${`readrent${tail}@example.com`}, now(), ${`readrent${tail}@example.com`},
            'PROFILE_DRAFT', 'together',
            ${sql.json({ categories_ok: true, "specialties_ok:rentals": true, profile_ok: true, photos_skipped: true, no_website: true, ratecard_together: true })})
    returning id`;
  await sql`insert into vendor_sources (vendor_id, kind, url_or_file, status) values (${v.id}, 'instagram', ${`https://www.instagram.com/ravi.read${tail}`}, 'not_needed')`;
  await sql`insert into vendor_services (vendor_id, category, subtype, specialties) values (${v.id}, 'rental', 'rentals', ${["bounce_houses"]})`;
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

// A tiny PNG: enough for the file check; the scripted Mia reads every file as the same list.
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

test("a renter adds a flyer at prices: Mia lists the items as drafts, the pro confirms one", async ({ page }) => {
  const v = await renterAtPrices();
  await signIn(page, v.phone);
  const a = answer(page);
  const upload = a.getByLabel(/Have a rate card or flyer\?/);
  await expect(upload).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);
  await upload.setInputFiles({ name: "flyer.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("I listed 3 items from it. Check each price and tap Confirm. I left out 1 I couldn't read clearly; add it yourself.")).toBeVisible();
  const prices = a.getByRole("list", { name: "Your prices" });
  await expect(prices.getByText("13x13 bounce house")).toBeVisible();
  await expect(prices.getByText("Tables and chairs set for 10")).toBeVisible();
  await expect(prices.getByText("Popcorn machine")).toBeVisible();
  await expect(prices.getByText("Water slide")).toHaveCount(0);
  await expect(prices.getByText("Draft")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await a.getByRole("button", { name: "Confirm 13x13 bounce house" }).click();
  await expect(prices.getByText("Confirmed")).toHaveCount(1);
  const rows = await sql`select p.name, p.base_cents, p.rate_cents, p.min_hours, p.confirmed_at is not null as confirmed, p.source from vendor_packages p join vendor_services s on s.id = p.service_id where s.vendor_id = ${v.id} order by p.name`;
  expect(rows.map((r) => ({ ...r, min_hours: r.min_hours === null ? null : Number(r.min_hours) }))).toEqual([
    { name: "13x13 bounce house", base_cents: 20000, rate_cents: null, min_hours: null, confirmed: true, source: "ratecard" },
    { name: "Popcorn machine", base_cents: null, rate_cents: 4500, min_hours: 2, confirmed: false, source: "ratecard" },
    { name: "Tables and chairs set for 10", base_cents: 6000, rate_cents: null, min_hours: null, confirmed: false, source: "ratecard" },
  ]);
});
