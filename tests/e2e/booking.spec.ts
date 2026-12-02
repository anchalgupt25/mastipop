// After the package, end to end (flow 03 + flow 09 pilot): Hold my date → the founder approves and
// records each pro's yes in /ops → Book by → Book and pay → My party → the founder records the deposit.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});

const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

async function latestCode(email: string, since: Date) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select subject from messages where to_address = ${email} and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (row) return String(row.subject).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

/** A finished plan (brief confirmed, email verified) for this browser, as if Mia's chat had just ended. */
async function finishedPlan(page: Page) {
  const date = inDays(40);
  const brief = {
    venue_status: "tentative",
    venue_pick: { name: "Lake Elizabeth picnic area", source_url: "https://example.com/venue" },
    zip: "94538",
    occasion: "birthday",
    date,
    kids: 15,
    adults: 20,
    theme: "Jungle",
    child: { names: ["Kavi"] },
    priorities: { decor: { wish: "must_have" }, cake: { wish: "must_have" } },
    cake: { style: "theme", diet: ["eggless"] },
    budget_cents: 120000,
    budget_firm: false,
  };
  const [h] = await sql`insert into hosts (email) values (${`book-${Date.now()}@example.com`}) returning id`;
  const [b] = await sql`insert into bookings (host_id, brief, zip, party_date, venue_status, kids, intake_completed_at) values (${h.id}, ${sql.json(brief)}, '94538', ${date}, 'tentative', 15, now()) returning id`;
  const [s] = await sql`insert into intake_sessions (booking_id, host_id) values (${b.id}, ${h.id}) returning id`;
  await page.context().addCookies([{ name: "mp_intake", value: s.id, url: page.url().startsWith("http") ? page.url() : "http://localhost:3100" }]);
  return b.id as string;
}

async function opsSignIn(page: Page) {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  // Its own ops address, so it never picks up the code of another test signing in at the same time.
  await page.getByLabel("Email").fill("ops-booking@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode("ops-booking@example.com", since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Pilot pros/ })).toBeVisible();
}

test("hold, the founder confirms each pro, then the host books and sees My party", async ({ page, browser }) => {
  await page.goto("/");
  const bookingId = await finishedPlan(page);

  // Host: Hold my date (free).
  await page.goto("/plan/package");
  await expect(page.getByRole("heading", { name: "Made for Kavi" })).toBeVisible();
  await page.getByRole("button", { name: /Hold my date/ }).click();
  await expect(page.getByText(/0 of \d+ pros confirmed/)).toBeVisible();
  await expect(page.getByRole("button", { name: /other choice/ })).toHaveCount(0);
  const [{ ref }] = await sql`select ref from bookings where id = ${bookingId}`;

  // Founder: approve, then each pro said yes.
  const ops = await (await browser.newContext()).newPage();
  await opsSignIn(ops);
  await ops.getByRole("link", { name: "Bookings" }).click();
  const card = ops.locator("section", { has: ops.getByRole("heading", { name: new RegExp(ref) }) });
  await card.getByRole("button", { name: "Approve and ask the pros" }).click();
  await expect(card.getByRole("button", { name: /said yes$/ }).first()).toBeVisible();
  const asked = await card.getByRole("button", { name: /said yes$/ }).count();
  for (let i = asked; i > 0; i--) {
    await card.getByRole("button", { name: /said yes$/ }).first().click();
    await expect(card.getByRole("button", { name: /said yes$/ })).toHaveCount(i - 1);
  }
  await expect(card.getByText(/waiting for the host to book/)).toBeVisible();

  // Host: Book by → the venue first, then book.
  await page.goto("/plan/package");
  await page.getByRole("link", { name: /Book by/ }).click();
  await expect(page.getByRole("heading", { name: "Book and pay" })).toBeVisible();
  await expect(page.getByText(/Your cake \(\$\d+\) is paid directly to your baker/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Book my party|Book it/ })).toBeDisabled();
  await page.getByLabel("Venue address").fill("40000 Paseo Padre Pkwy, Fremont");
  await page.getByRole("button", { name: "It's booked, save the address" }).click();
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.getByRole("button", { name: /Book my party|Book it/ }).click();

  await expect(page.getByRole("heading", { name: "It's happening" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pay your baker" })).toBeVisible();
  await page.getByRole("button", { name: "I've paid my baker" }).click();
  await expect(page.getByText("Paid. Waiting for your baker to confirm")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

  // Founder: record the deposit with its Zelle confirmation.
  await ops.reload();
  const deposit = card.locator(".ops-option", { hasText: "Deposit" });
  await deposit.getByLabel("Zelle confirmation").fill("ZL-E2E-1");
  await deposit.getByRole("button", { name: "Record payment" }).click();
  await expect(card.getByText("Received · ZL-E2E-1")).toBeVisible();
  const [b] = await sql`select state from bookings where id = ${bookingId}`;
  expect(b.state).toBe("BOOKED");
});
