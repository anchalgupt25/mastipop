// Flow 10 part 2 on a phone: a pro opens the quote link from their message, sees the family's picture
// and party (never the budget or the family's name), answers by tap and sends the quote.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const SECRET = process.env.AUTH_SECRET ?? "e2e-test-only-auth-secret-0123456789abcdef";
const TINY_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");
const made: { vendor?: string; booking?: string } = {};

test.afterAll(async () => {
  if (made.booking) await sql`update scheduled_jobs set state = 'cancelled' where entity = 'quote_request' and entity_id in (select id from quote_requests where booking_id = ${made.booking}) and state = 'pending'`;
  if (made.vendor) await sql`update vendors set removed_at = now() where id = ${made.vendor}`;
  await sql.end();
});

async function setUp() {
  const [v] = await sql`insert into vendors (contact_name, business_name, display_name, onboarding_state, city, categories) values ('E2e Quoter', 'E2e Quote Decor', 'E2e Quote Decor', 'ACTIVE', 'Fremont', array['decor']::text[]) returning id`;
  made.vendor = v.id;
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
  made.booking = b.id;
  const path = `inspiration/${b.id}/${photo}`;
  const full = join(process.env.MEDIA_DIR ?? join(process.cwd(), ".scratch", "vendor-media"), path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, TINY_PNG);
  await sql`insert into inspiration_photos (id, booking_id, area, storage_path, content_type, sha256) values (${photo}, ${b.id}, 'decor', ${path}, 'image/png', ${`e2e-${photo}`})`;
  const [q] = await sql`insert into quote_requests (booking_id, area, vendor_id, sent_at, reply_by) values (${b.id}, 'decor', ${v.id}, now(), now() + interval '1 day') returning id`;
  const token = randomBytes(24).toString("base64url");
  const hash = createHmac("sha256", SECRET).update(`vendor-link:${token}`).digest("hex");
  await sql`insert into vendor_links (vendor_id, purpose, redirect_to, token_hash, created_at, expires_at) values (${v.id}, 'quote', ${`/pro/quote/${q.id}`}, ${hash}, now(), now() + interval '2 days')`;
  return { token, requestId: q.id as string };
}

test("a pro answers a quote request by tap", async ({ page }) => {
  const { token, requestId } = await setUp();
  await page.goto(`/pro/r/${token}`);
  await expect(page).toHaveURL(new RegExp(`/pro/quote/${requestId}$`));
  await expect(page.getByRole("heading", { name: "Quote request: decor" })).toBeVisible();
  await expect(page.getByText("Fremont (exact address after booking)")).toBeVisible();
  await expect(page.getByText("Birthday, turning 4")).toBeVisible();
  await expect(page.getByText("They'd like it just as it is in the picture.")).toBeVisible();
  await expect(page.getByText(/9,876|Secretchild/)).toHaveCount(0);
  const img = page.getByRole("img", { name: /picture 1/ });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);

  const send = page.getByRole("button", { name: /Send my quote/ });
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Yes, similar with small changes" }).click();
  await page.getByLabel("What would you change, and how?").fill("Paper leaves instead of fabric");
  await expect(page.getByText("How close will it look?")).toHaveCount(0);
  await page.getByLabel(/Backdrop \+ welcome board/).fill("450");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-quote-form.png`, fullPage: true });
  await send.click();
  await expect(page.getByRole("status")).toContainText("Your quote is with Mia");
  await expect(page.getByText(/With welcome board and arch \$450/)).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pro-quote-sent.png`, fullPage: true });

  const [r] = await sql`select state, needs_founder_ok from quote_requests where id = ${requestId}`;
  expect(r).toEqual({ state: "ANSWERED", needs_founder_ok: true }); // no public price on file: the founder checks it
  // Opening the used link again goes to sign-in, which brings them back here.
  await page.context().clearCookies();
  await page.goto(`/pro/r/${token}`);
  await expect(page).toHaveURL((u) => u.pathname === "/pro/signin" && u.searchParams.get("next") === `/pro/quote/${requestId}`);
});
