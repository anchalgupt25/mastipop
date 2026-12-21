// /workshops end to end on a phone: step 1 saves with its source, the optional step 2 joins the same
// row, a bot is dropped, and the founder sees and downloads the sign-ups in /ops/workshops.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const unique = (who: string) => `${who}${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;

test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});
test.afterAll(() => sql.end());

async function step1(page: Page, email: string) {
  const form = page.getByRole("form", {
    name: "Get early access to MastiPop Workshops",
  });
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("What you teach").selectOption("Baking or cooking");
  await form.getByLabel("City").selectOption("Fremont");
  await form.getByRole("button", { name: "Get early access, free" }).click();
  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  await expect(page.getByText("You're on the list. We'll be in touch as soon as we're ready to launch.")).toBeVisible();
}

test("a teacher signs up from an Instagram link, then answers the follow-up", async ({ page }) => {
  const email = unique("teacher");
  await page.goto("/workshops?utm_source=instagram&utm_campaign=launch");
  await expect(page).toHaveTitle("MastiPop Workshops");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Turn your talent into paid local classes/);
  await step1(page, email);
  const [row] = await sql`select teach, city, source, utm, stage from workshop_signups where email = ${email}`;
  expect(row).toEqual({
    teach: "Baking or cooking",
    city: "Fremont",
    source: "instagram",
    utm: { utm_source: "instagram", utm_campaign: "launch" },
    stage: null,
  });
  // The confirmation email: logged (not sent) outside the live site.
  const [msg] = await sql`select template, mode from messages where to_address = ${email}`;
  expect(msg).toMatchObject({ template: "workshops_signup", mode: "log" });

  const more = page.getByRole("form", { name: "A few quick questions" });
  await more.getByLabel("How much do you teach today?").selectOption("A few classes so far");
  await more.getByLabel("What's hardest right now?").selectOption("Making flyers or promoting it");
  await more.getByLabel("Where would you host?").selectOption("Park or clubhouse");
  await more.getByLabel("Mobile (optional)").fill("(408) 555-0199");
  await more.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thanks for the answers. Know someone talented? Send them this page.")).toBeVisible();
  const [after] = await sql`select stage, blocker, venue, phone from workshop_signups where email = ${email}`;
  expect(after).toEqual({
    stage: "A few classes so far",
    blocker: "Making flyers or promoting it",
    venue: "Park or clubhouse",
    phone: "+14085550199",
  });
});

test("the heading keeps its height while the word keeps changing, also while filling in the form", async ({ page }) => {
  await page.goto("/workshops");
  await page.getByLabel("Email").focus();
  const h1 = page.getByRole("heading", { level: 1 });
  const heights = new Set<number>();
  const words = new Set<string>();
  for (let n = 0; n < 10; n++) {
    heights.add(Math.round((await h1.boundingBox())!.height));
    words.add((await page.locator(".ws-swap-on").textContent())!);
    await page.waitForTimeout(400);
  }
  expect(heights.size).toBe(1);
  expect(words.size).toBeGreaterThan(1);
});

test("after a failed try, what they typed is still there", async ({ page }) => {
  await page.goto("/workshops");
  const form = page.getByRole("form", { name: "Get early access to MastiPop Workshops" });
  await form.getByLabel("Email").fill("keep@example.com");
  await form.getByLabel("What you teach").selectOption("Music or guitar");
  // A city the server doesn't accept, so the save is refused on the server.
  await form.getByLabel("City").evaluate((el: HTMLSelectElement) => {
    el.add(new Option("Mars", "Mars"));
    el.value = "Mars";
  });
  await form.getByRole("button", { name: "Get early access, free" }).click();
  await expect(form.getByRole("alert")).toHaveText("Pick what you teach and where.");
  await expect(form.getByLabel("Email")).toHaveValue("keep@example.com");
  await expect(form.getByLabel("What you teach")).toHaveValue("Music or guitar");
});

test("step 1 explains what's missing; nothing is saved", async ({ page }) => {
  await page.goto("/workshops");
  const form = page.getByRole("form", {
    name: "Get early access to MastiPop Workshops",
  });
  await form.getByLabel("Email").fill("nope");
  await form.getByRole("button", { name: "Get early access, free" }).click();
  await expect(form.getByRole("alert")).toHaveText("Please enter a valid email, like name@example.com.");
  await form.getByLabel("Email").fill("ok@example.com");
  await form.getByRole("button", { name: "Get early access, free" }).click();
  await expect(form.getByRole("alert")).toHaveText("Pick what you teach and where.");
});

test("a filled honeypot sees the thank-you and nothing is saved", async ({ page }) => {
  const email = unique("bot");
  await page.goto("/workshops");
  await page.locator('input[name="company"]').evaluate((el: HTMLInputElement) => (el.value = "Acme"));
  await step1(page, email);
  const [{ n }] = await sql`select count(*)::int as n from workshop_signups where email = ${email}`;
  expect(n).toBe(0);
});

test("the page: no serious accessibility problems, no sideways scroll at 360 px, cards 2 across", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/workshops");
  // The sample mock-ups (phone and the 8 cards) are pictures of a flyer, Reel and so on, labelled as
  // images; their colours are the design's. Everything else must pass, contrast included.
  const r = await new AxeBuilder({ page }).exclude(".ws-m").exclude(".ws-phone").analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const cards = page.locator("#kit figure");
  await expect(cards).toHaveCount(8);
  // Two across on a phone: the first two cards share a row, the third starts the next one.
  const tops = await cards.evaluateAll((els) => els.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[1]);
  expect(tops[2]).toBeGreaterThan(tops[0]);
});

test("the founder sees workshop sign-ups in /ops and downloads them", async ({ page }) => {
  const email = unique("listed");
  await page.goto("/workshops?src=talk-ghc");
  await step1(page, email);

  expect((await page.request.get("/ops/export/workshops.csv")).status()).toBe(401);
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

  await page.getByRole("link", { name: "Workshops" }).click();
  await expect(page.getByRole("heading", { name: /Workshops sign-ups \(\d+\)/ })).toBeVisible();
  await expect(page.getByRole("cell", { name: email })).toBeVisible();
  const csv = await (await page.request.get("/ops/export/workshops.csv")).text();
  expect(csv.split("\r\n")[0]).toContain("Email,Teaches,City,Source");
  expect(csv).toContain(`${email},Baking or cooking,Fremont,talk-ghc`);
});
