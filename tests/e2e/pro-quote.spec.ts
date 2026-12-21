// Flow 10 part 2 on a phone (fixed-price ask, 2026-12-20): a pro opens the job link from their message,
// sees "New decor job for $X" from their own list, the family's picture and party (never the budget or
// the family's name), says they're available, describes small changes, then confirms by tap.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const SECRET = process.env.AUTH_SECRET ?? "e2e-test-only-auth-secret-0123456789abcdef";
const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");
const made: { vendors: string[]; bookings: string[] } = { vendors: [], bookings: [] };

test.afterAll(async () => {
  for (const b of made.bookings) await sql`update scheduled_jobs set state = 'cancelled' where entity = 'quote_request' and entity_id in (select id from quote_requests where booking_id = ${b}) and state = 'pending'`;
  for (const v of made.vendors) await sql`update vendors set removed_at = now() where id = ${v}`;
  await sql.end();
});

async function setUp() {
  const [v] = await sql`insert into vendors (contact_name, business_name, display_name, onboarding_state, city, categories) values ('E2e Quoter', 'E2e Quote Decor', 'E2e Quote Decor', 'ACTIVE', 'Fremont', array['decor']::text[]) returning id`;
  made.vendors.push(v.id);
  const photo = randomUUID();
  const brief = {
    zip: "94538",
    occasion: "birthday",
    date: "2027-05-08",
    time_of_day: "afternoon",
    kids: 12,
    theme: "E2e safari",
    child: { names: ["Secretchild"], age_turning: 4 },
    priorities: { decor: { wish: "must_have", rating: 5 } },
    inspiration_decor: { photos: [{ id: photo, note: "The green arch" }], fidelity: "exact" },
    budget_firm: true,
    budget_cents: 987600,
  };
  const [b] = await sql`insert into bookings (state, zip, party_date, time_of_day, brief) values ('PACKAGE_REVIEW', '94538', '2027-05-08', 'afternoon', ${sql.json(brief)}) returning id`;
  made.bookings.push(b.id);
  const path = `inspiration/${b.id}/${photo}`;
  const full = join(process.env.MEDIA_DIR ?? join(process.cwd(), ".scratch", "vendor-media"), path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, TINY_PNG);
  await sql`insert into inspiration_photos (id, booking_id, area, storage_path, content_type, sha256) values (${photo}, ${b.id}, 'decor', ${path}, 'image/png', ${`e2e-${photo}`})`;
  const offer = [
    { key: "full_cents", cents: 45000, pkgId: randomUUID(), setup: "Jungle arch set", by: "mia" },
    { key: "backdrop_cents", cents: 30000, pkgId: randomUUID(), setup: "Jungle backdrop", by: "mia" },
  ];
  const [q] = await sql`insert into quote_requests (booking_id, area, vendor_id, sent_at, reply_by, offer_sizes) values (${b.id}, 'decor', ${v.id}, now(), now() + interval '1 day', ${sql.json(offer)}) returning id`;
  const token = randomBytes(24).toString("base64url");
  const hash = createHmac("sha256", SECRET).update(`vendor-link:${token}`).digest("hex");
  await sql`insert into vendor_links (vendor_id, purpose, redirect_to, token_hash, created_at, expires_at) values (${v.id}, 'quote', ${`/pro/quote/${q.id}`}, ${hash}, now(), now() + interval '2 days')`;
  return { token, requestId: q.id as string };
}

test("a pro says they're available, describes a small change and confirms by tap", async ({ page }) => {
  const { token, requestId } = await setUp();
  await page.goto(`/pro/r/${token}`);
  await expect(page).toHaveURL(new RegExp(`/pro/quote/${requestId}$`));
  await expect(page.getByRole("heading", { name: "New decor job for $450 on Sat, May 8, afternoon" })).toBeVisible();
  await expect(page.getByText("$450 for backdrop, cake stand, welcome board and small arch, or $300 if the family keeps it to backdrop and cake stand.")).toBeVisible();
  await expect(page.getByText("Fremont (exact address after booking)")).toBeVisible();
  await expect(page.getByText("Birthday, turning 4")).toBeVisible();
  await expect(page.getByText("They'd like it just as it is in the picture.")).toBeVisible();
  await expect(page.getByText(/9,876|Secretchild|Jungle arch set/)).toHaveCount(0);
  const img = page.getByRole("img", { name: /picture 1/ });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  await expect(page.getByRole("heading", { name: "Are you available?" })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-job-ask.png`, fullPage: true });

  await page.getByRole("button", { name: "Yes, I'm available" }).click();
  const next = page.getByRole("button", { name: "Next" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Similar, with some changes" }).click();
  await page.getByLabel("What would you change?").fill("Paper leaves instead of fabric");
  // No price to type: it comes from their list.
  await expect(page.getByRole("textbox")).toHaveCount(1);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-job-recreate.png`, fullPage: true });
  await next.click();

  await expect(page.getByRole("heading", { name: "Do the design, date, time and price work for you?" })).toBeVisible();
  await expect(page.getByText("We'll confirm the booking within 48 hours.")).toBeVisible();
  await expect(page.getByText("We'd tell the family: “One small change from our pro: paper leaves instead of fabric.”")).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-job-confirm.png`, fullPage: true });
  let [r] = await sql`select state from quote_requests where id = ${requestId}`;
  expect(r.state).toBe("ANSWERED");
  await page.getByRole("button", { name: "Yes, it all works" }).click();
  await expect(page.getByRole("status")).toHaveText("Thank you. We'll confirm the booking within 48 hours.");
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-job-confirmed.png`, fullPage: true });

  [r] = await sql`select state, needs_founder_ok from quote_requests where id = ${requestId}`;
  expect(r).toEqual({ state: "CONFIRMED", needs_founder_ok: true }); // no public price on file: the founder checks it
  const [item] = await sql`select change_size, family_words, full_cents, backdrop_cents from quote_items where quote_request_id = ${requestId}`;
  expect(item).toEqual({ change_size: "small", family_words: "One small change from our pro: paper leaves instead of fabric.", full_cents: 45000, backdrop_cents: 30000 });
  // Opening the used link again goes to sign-in, which brings them back here.
  await page.context().clearCookies();
  await page.goto(`/pro/r/${token}`);
  await expect(page).toHaveURL((u) => u.pathname === "/pro/signin" && u.searchParams.get("next") === `/pro/quote/${requestId}`);
});

test("large changes: the pro is thanked and the answer isn't used", async ({ page }) => {
  const { token, requestId } = await setUp();
  await page.goto(`/pro/r/${token}`);
  await page.getByRole("button", { name: "Yes, I'm available" }).click();
  await page.getByRole("button", { name: "Similar, with some changes" }).click();
  await page.getByLabel("What would you change?").fill("A completely different layout with a round arch");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status")).toContainText("Those changes are bigger than this family is after");
  const [r] = await sql`select state from quote_requests where id = ${requestId}`;
  expect(r.state).toBe("DECLINED");
});
