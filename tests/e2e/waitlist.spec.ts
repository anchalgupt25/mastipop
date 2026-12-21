// Golden path 1 (docs/test-plan-and-evals.md §2): a parent joins the waitlist (/waitlist) from a QR link,
// and a duplicate email shows the same thank-you. Plus flow 01's page rules. Links between pages: site-links.spec.ts.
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
  await page.goto("/waitlist?src=talk-ghc&utm_campaign=nov-talk");
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  await expect(page.getByRole("status").getByText(/We'll send your invite to try MastiPop\./)).toBeVisible();

  const [row] = await sql`select kind, city, source, utm from waitlist where email = ${email}`;
  expect(row).toMatchObject({ kind: "host", city: "Fremont", source: "qr", utm: { src: "talk-ghc", utm_campaign: "nov-talk" } });
  const [msg] = await sql`select template, mode from messages where to_address = ${email}`;
  expect(msg).toMatchObject({ template: "waitlist_host", mode: "log" });
});

test("the same email twice: same thank-you, one row", async ({ page }) => {
  const email = unique("twice");
  await page.goto("/waitlist");
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  await page.goto("/waitlist?visit=2"); // a fresh visit
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  const [{ n }] = await sql`select count(*)::int as n from waitlist where email = ${email}`;
  expect(n).toBe(1);
});

test("party month: pick a month and a later year", async ({ page }) => {
  const email = unique("month");
  await page.goto("/waitlist");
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
  await page.goto("/waitlist");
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
  await page.goto("/waitlist");
  const form = page.getByRole("form", { name: "Join the waitlist" });
  await form.getByLabel("Month").selectOption("01");
  await expect(form.getByLabel("Year").locator(`option[value="${y}"]`)).toBeDisabled();
});

test("'Send me updates' is ticked by default and can be unticked", async ({ page }) => {
  await page.goto("/waitlist");
  const box = page.getByRole("form", { name: "Join the waitlist" }).getByLabel("Send me updates about MastiPop");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
});

test("an invalid email shows an inline error and saves nothing", async ({ page }) => {
  await page.goto("/waitlist");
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

test("home page basics: title, description, share image, FAQ data, no emoji, no food", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/MastiPop/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image/);
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(ld ?? "{}")["@type"]).toBe("FAQPage");
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\p{Emoji_Presentation}/u);
  expect(text).not.toMatch(/pizza|chaat|catering/i);
  await expect(page.getByText("One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout.").first()).toBeVisible();
});

test("no cookies are set", async ({ page, context }) => {
  await page.goto("/");
  await page.goto("/waitlist");
  expect(await context.cookies()).toEqual([]);
});

for (const path of ["/", "/waitlist"]) {
  test(`${path}: no serious accessibility problems`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  test(`${path}: works at 360 px with no sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
  });
}

test("the privacy page exists and is linked from the footer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "mastipopadmin@gmail.com" })).toHaveAttribute("href", "mailto:mastipopadmin@gmail.com");
  await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
});

const events = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __mpEvents?: { event: string; props: object }[] }).__mpEvents ?? []);

test("funnel events fire: button tap on the home page", async ({ page }) => {
  await page.goto("/");
  // Keep the page here so its events can be read after the tap.
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault(), true));
  await page.getByRole("main").getByRole("link", { name: "Plan my party" }).first().click();
  await expect.poll(() => events(page)).toEqual(expect.arrayContaining([expect.objectContaining({ event: "waitlist_cta_click", props: { kind: "host", to: "/plan" } })]));
});

test("funnel events fire: view and submit on /waitlist", async ({ page }) => {
  const email = unique("events");
  await page.goto("/waitlist?src=talk-ghc");
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();
  expect(await events(page)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ event: "waitlist_view", props: { kind: "host", source: "qr" } }),
      expect.objectContaining({ event: "waitlist_submit", props: { kind: "host", source: "qr" } }),
    ]),
  );
});

test("the founder sees parents' waitlist sign-ups in /ops and downloads them", async ({ page }) => {
  const email = unique("listed");
  await page.goto("/waitlist?src=talk-ghc");
  await joinAsParent(page, email);
  await expect(page.getByRole("heading", { name: "You're on the list." })).toBeVisible();

  expect((await page.request.get("/ops/export/waitlist.csv")).status()).toBe(401);
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill("ops@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  let code = "";
  for (let i = 0; i < 20 && !code; i++) {
    const [m] =
      await sql`select subject from messages where to_address = 'ops@example.com' and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (m) code = String(m.subject).match(/\d{6}/)![0];
    else await new Promise((r) => setTimeout(r, 250));
  }
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Approved pros/ })).toBeVisible();

  await page.getByRole("link", { name: "Waitlist" }).click();
  await expect(page.getByRole("heading", { name: /Parents waitlist \(\d+\)/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: email })).toBeVisible();
  const csv = await (await page.request.get("/ops/export/waitlist.csv")).text();
  expect(csv.split("\r\n")[0]).toBe("Signed up (Pacific),Name,Email,Mobile,City,Party month,Source,Tags,OK to email news");
  expect(csv).toContain(`Priya Sharma,${email},,Fremont,,QR code,src=talk-ghc,`);
});
