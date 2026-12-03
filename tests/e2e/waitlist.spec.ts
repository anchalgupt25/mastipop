// Golden path 1 (docs/test-plan-and-evals.md §2): a parent joins from a QR link,
// a vendor joins, a duplicate email shows the same thank-you. Plus flow 01's page rules.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());

const unique = (who: string) => `${who}${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;

async function joinAsParent(page: import("@playwright/test").Page, email: string) {
  const form = page.getByRole("form", { name: "Join the waitlist" });
  await form.getByLabel("Your name").fill("Priya Sharma");
  await form.getByLabel("Email").fill(email);
  await form.getByText("Fremont", { exact: true }).click();
  await form.getByRole("button", { name: "Join the waitlist" }).click();
}

test("a parent joins from a QR link; source and tags are saved", async ({ page }) => {
  const email = unique("parent");
  await page.goto("/?src=talk-ghc&utm_campaign=nov-talk");
  await page.getByRole("link", { name: "I'm planning a party" }).first().click();
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  await expect(page.getByRole("status").getByText(/We'll send your invite to try MastiPop\./)).toBeVisible();

  const [row] = await sql`select kind, city, source, utm from waitlist where email = ${email}`;
  expect(row).toMatchObject({ kind: "host", city: "Fremont", source: "qr", utm: { src: "talk-ghc", utm_campaign: "nov-talk" } });
  const [msg] = await sql`select template, mode from messages where to_address = ${email}`;
  expect(msg).toMatchObject({ template: "waitlist_host", mode: "log" });
});

test("a vendor joins", async ({ page }) => {
  const email = unique("vendor");
  await page.goto("/pros");
  const form = page.getByRole("form", { name: "Join MastiPop Pros" });
  await form.getByLabel("Your name").fill("Meena");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Phone").fill("(408) 555-0199");
  await form.getByText("Balloons & decor", { exact: true }).click();
  await form.getByRole("button", { name: "Register my interest" }).click();
  await expect(page.getByRole("heading", { name: "Thanks!" })).toBeVisible();
  await expect(page.getByRole("status").getByText("We'll text you when sign-up for MastiPop Pros opens.")).toBeVisible();
  const rows = await sql`select phone, vendor_categories from waitlist where email = ${email}`;
  expect(rows).toEqual([{ phone: "+14085550199", vendor_categories: ["Balloons & decor"] }]);
});

test("the same email twice: same thank-you, one row", async ({ page }) => {
  const email = unique("twice");
  await page.goto("/#host");
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  await page.goto("/?visit=2#host"); // a fresh visit
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  const [{ n }] = await sql`select count(*)::int as n from waitlist where email = ${email}`;
  expect(n).toBe(1);
});

test("pros have their own page; the home page has only the parents' form", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("form", { name: "Join MastiPop Pros" })).toHaveCount(0);
  await page.getByRole("link", { name: "I'm a party pro" }).click();
  await expect(page).toHaveURL(/\/pros$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Party jobs that come to you.");
  await expect(page.getByRole("form", { name: "Join the waitlist" })).toHaveCount(0);
  await expect(page.getByText(/vendor/i)).toHaveCount(0);
  await expect(page.getByText(/\$\d+ /)).toHaveCount(0); // the only dollar figure is the labelled example job
  for (const kind of ["Kids' birthdays", "Bridal showers", "Baby showers", "Corporate events"]) await expect(page.getByText(kind, { exact: true })).toBeVisible();
  // A fresh load: after a link click, Next keeps the previous page hidden in the DOM.
  await page.goto("/pros");
  await expect(page.locator("body")).not.toContainText("South Bay");
  // The fee isn't the headline: the banner leads with what pros don't pay; the % is in the FAQ, from config.
  await expect(page.locator(".promise").nth(1)).toHaveText("Founding pros: the first 10 pros we approve pay no MastiPop fee for 12 months. All we ask is your honest feedback.");
  await expect(page.locator(".promise").first()).toHaveText("Free to join. No lead fees, no subscriptions. MastiPop keeps 10% of your price only when you're booked, and every offer shows exactly what you take home.");
  await page.getByText("What does it cost to join?").click();
  await expect(page.getByText(/a 10% service fee on the jobs you take/)).toBeVisible();
  // Parties include bridal showers and corporate events: pros read "clients", not parents or families.
  await expect(page.locator("main")).not.toContainText(/\bparents?\b|\bfamilies\b/i);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /bridal and baby showers, corporate events/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/pros\/opengraph-image/);
});

for (const old of ["/#vendor", "/#pro"]) {
  test(`old ${old} links go to /pros`, async ({ page }) => {
    await page.goto(old);
    await expect(page).toHaveURL(/\/pros$/);
    await expect(page.getByRole("form", { name: "Join MastiPop Pros" })).toBeVisible();
  });
}

test("the pros page: no serious accessibility problems, works at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/pros");
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("a vendor's details stay filled in after an error", async ({ page }) => {
  await page.goto("/pros");
  const form = page.getByRole("form", { name: "Join MastiPop Pros" });
  await form.getByLabel("Your name").fill("Meena");
  await form.getByLabel("Business name").fill("Petal & Pop");
  await form.getByLabel("Email").fill("meena@example.com");
  await form.getByText("Balloons & decor", { exact: true }).click();
  await form.getByRole("button", { name: "Register my interest" }).click(); // no phone yet
  await expect(form.getByText(/phone number/)).toBeVisible();
  await expect(form.getByLabel("Your name")).toHaveValue("Meena");
  await expect(form.getByLabel("Business name")).toHaveValue("Petal & Pop");
  await expect(form.getByRole("checkbox", { name: "Balloons & decor" })).toBeChecked();
});

test("party month: pick a month and a later year", async ({ page }) => {
  const email = unique("month");
  await page.goto("/#host");
  const form = page.getByRole("form", { name: "Join the waitlist" });
  await form.getByLabel("Your name").fill("Priya");
  await form.getByLabel("Email").fill(email);
  await form.getByText("Fremont", { exact: true }).click();
  const year = form.getByLabel("Year");
  const years = await year.locator("option").allTextContents();
  expect(years.length).toBeGreaterThanOrEqual(3); // placeholder + at least this year and next
  await form.getByLabel("Month").selectOption("03");
  await year.selectOption(years[2]); // next year
  await form.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  const [row] = await sql`select party_month from waitlist where email = ${email}`;
  expect(row.party_month).toBe(`${years[2]}-03`);
});

test("months that have passed aren't offered for this year", async ({ page }) => {
  await page.goto("/#host");
  const form = page.getByRole("form", { name: "Join the waitlist" });
  const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" }).format(new Date());
  const [y, m] = thisMonth.split("-").map(Number);
  await form.getByLabel("Year").selectOption(String(y));
  const months = await form.getByLabel("Month").locator("option").allTextContents();
  expect(months.length).toBe(1 + (12 - m + 1)); // placeholder + this month onward
  await form.getByLabel("Year").selectOption(String(y + 1));
  expect(await form.getByLabel("Month").locator("option").count()).toBe(13);
});

test("a past month picked first can't be combined with this year", async ({ page }) => {
  const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" }).format(new Date());
  const [y, m] = thisMonth.split("-").map(Number);
  test.skip(m === 1, "no past months in January");
  await page.goto("/#host");
  const form = page.getByRole("form", { name: "Join the waitlist" });
  await form.getByLabel("Month").selectOption("01");
  await expect(form.getByLabel("Year").locator(`option[value="${y}"]`)).toBeDisabled();
});

test("'Send me updates' is ticked by default and can be unticked", async ({ page }) => {
  await page.goto("/#host");
  const box = page.getByRole("form", { name: "Join the waitlist" }).getByLabel("Send me updates about MastiPop");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
});

test("an invalid email shows an inline error and saves nothing", async ({ page }) => {
  await page.goto("/#host");
  const form = page.getByRole("form", { name: "Join the waitlist" });
  await form.getByLabel("Your name").fill("Priya");
  await form.getByLabel("Email").fill("priya@example");
  await form.getByText("Fremont", { exact: true }).click();
  await form.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(form.getByText(/It should look like name@example.com/)).toBeVisible();
  await expect(form.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  // Nothing typed is lost: they only fix the email.
  await expect(form.getByLabel("Your name")).toHaveValue("Priya");
  await expect(form.getByLabel("Email")).toHaveValue("priya@example");
  await expect(form.getByRole("radio", { name: "Fremont" })).toBeChecked();
  const [{ n }] = await sql`select count(*)::int as n from waitlist where email = 'priya@example'`;
  expect(n).toBe(0);
});

test("page basics: title, description, share image, FAQ data, no emoji, no food", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/MastiPop/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image/);
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(ld ?? "{}")["@type"]).toBe("FAQPage");
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\p{Emoji_Presentation}/u);
  expect(text).not.toMatch(/pizza|chaat|catering/i);
  await expect(page.getByText("You pay what pros charge. No MastiPop fees for you.").first()).toBeVisible();
});

test("no cookies are set", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "I'm planning a party" }).first().click();
  expect(await context.cookies()).toEqual([]);
});

test("the waitlist page has no serious accessibility problems", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("works at 360 px with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});

test("the privacy page exists and is linked from the footer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "mastipopadmin@gmail.com" })).toHaveAttribute("href", "mailto:mastipopadmin@gmail.com");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
});

test("funnel events fire: view, button tap, submit", async ({ page }) => {
  const email = unique("events");
  await page.goto("/?src=talk-ghc");
  await page.getByRole("link", { name: "I'm planning a party" }).first().click();
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  const events = await page.evaluate(() => (window as unknown as { __mpEvents: { event: string; props: object }[] }).__mpEvents);
  expect(events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ event: "waitlist_view" }),
      expect.objectContaining({ event: "waitlist_cta_click", props: { kind: "host" } }),
      expect.objectContaining({ event: "waitlist_submit", props: { kind: "host", source: "qr" } }),
    ]),
  );
});
