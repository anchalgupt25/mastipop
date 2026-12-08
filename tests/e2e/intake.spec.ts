// Host intake end to end (flow 02 + flow 06 email gate), with the scripted Mia (MIA_PROVIDER=scripted):
// venue not booked → venues found → tentative pick → … → summary → email code → package.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
// Every run signs in from this computer, so clear its code history first: the hourly send limit
// per IP (config.auth.otp_max_sends_per_hour) would otherwise block repeat runs.
test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});

const widget = (page: Page) => page.getByRole("region", { name: "Your answer" });
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

async function latestCode(email: string) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select subject from messages where to_address = ${email} and template = 'signin_code' order by created_at desc limit 1`;
    if (row) return String(row.subject).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

test("a parent plans from venue to the email gate", async ({ page }) => {
  test.setTimeout(90_000);
  const email = `intake${Date.now()}@example.com`;
  await page.goto("/plan?src=talk-e2e");
  await expect(page.getByText("First: is your venue booked?")).toBeVisible();

  await widget(page).getByRole("button", { name: "Not yet" }).click();
  await widget(page).getByLabel("Your ZIP").fill("94538");
  await widget(page).getByRole("button", { name: "Birthday" }).click();
  await widget(page).getByLabel("Party date").fill(inDays(30));
  await widget(page).getByRole("button", { name: "Afternoon" }).click();
  await widget(page).getByRole("button", { name: "Outdoor" }).click();
  await widget(page).getByRole("button", { name: "Find venues" }).click();

  // Venue cards come only from search results, with a source link each.
  await expect(widget(page).getByText("Central Park picnic area (example)")).toBeVisible();
  await expect(widget(page).getByRole("link", { name: "Source" }).first()).toHaveAttribute("href", /example\.com/);
  await expect(widget(page).getByText(/Check details/)).toBeVisible();
  await widget(page).getByRole("button", { name: "I'm leaning towards this" }).first().click();

  // Early save offered once; skip it.
  await expect(widget(page).getByLabel("Your email")).toBeVisible();
  await widget(page).getByRole("button", { name: "Skip" }).click();

  await widget(page).getByRole("button", { name: "More kids" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByRole("button", { name: "Give me ideas" }).click();
  await widget(page).getByLabel("Birthday child's name").fill("Myra");
  await widget(page).getByLabel("Age they're turning").fill("5");
  await widget(page).getByLabel("What are they into?").fill("dinosaurs");
  await widget(page).getByRole("button", { name: "Show me themes" }).click();
  const pick = widget(page).getByRole("button", { name: /Mia's pick/ });
  await expect(pick).toHaveCount(1);
  await expect(pick).toContainText("Dinosaurs");
  await pick.click();

  // "What's she into?" is skipped: the parent already said (dinosaurs) on the theme form.
  await widget(page).getByRole("group", { name: "Decor" }).getByRole("button", { name: "Must have" }).click();
  await widget(page).getByRole("group", { name: "Return gifts" }).getByRole("button", { name: "Nice to have" }).click();
  await widget(page).getByRole("group", { name: "Cake" }).getByRole("button", { name: "Must have" }).click();
  await widget(page).getByRole("group", { name: "Activities" }).getByRole("button", { name: "Must have" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Cake: style, flavour, diet.
  await widget(page).getByRole("button", { name: "Theme cake" }).click();
  await widget(page).getByRole("button", { name: "Chocolate" }).click();
  await widget(page).getByRole("button", { name: "Eggless" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Activities: 3 from the list (the first fits the theme) plus Mia's labelled idea; ranked by tapping.
  const cards = widget(page).locator("button.activity");
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toContainText("Fits your theme");
  await expect(widget(page).getByText("Mia's idea, we'll check with our pros")).toBeVisible();
  await cards.first().click();
  await widget(page).getByRole("button", { name: /Build a story den/ }).click();
  await expect(cards.first()).toContainText("1st choice");
  await expect(widget(page).getByRole("button", { name: /Build a story den/ })).toContainText("2nd choice");
  await expect(widget(page).getByText(/We'll book one activity/)).toBeVisible();
  // The parent's own idea joins the ranking, and must stay ranked.
  await widget(page).getByLabel(/Have your own idea/).fill("Puppet theatre");
  await widget(page).getByRole("button", { name: "Add", exact: true }).click();
  await expect(widget(page).getByRole("button", { name: /Puppet theatre/ })).toContainText("3rd choice");
  await widget(page).getByRole("button", { name: /Puppet theatre/ }).click();
  await expect(widget(page).getByRole("button", { name: "Continue" })).toBeDisabled();
  await widget(page).getByRole("button", { name: /Puppet theatre/ }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Return gifts: pick a style, then the amount per gift.
  await widget(page).getByRole("button", { name: "Theme-based" }).click();
  await widget(page).getByLabel(/About how much per gift/).fill("10");
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Makeup and hair: at the pro's place before the party; the address comes after booking.
  await widget(page).getByRole("button", { name: "Yes, please" }).click();
  await expect(widget(page)).toContainText("Done at the pro's place in their city, before the party.");
  await widget(page).getByRole("button", { name: "Makeup" }).click();
  await widget(page).getByRole("button", { name: "More people" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".bubble.me").last()).toContainText("Makeup for 2 people (mom).");

  await widget(page).getByLabel(/Rough budget/).fill("1500");
  await widget(page).getByRole("button", { name: "Firm" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByRole("button", { name: "3-5" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByRole("button", { name: "Not sure yet" }).click(); // what kids should remember
  await widget(page).getByRole("button", { name: "Nut-free" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Just me" }).click();

  // Summary lists what was said, with a way to change each item.
  await expect(widget(page).getByText("Up to $1,500")).toBeVisible();
  await expect(widget(page).getByRole("button", { name: "Change Theme" })).toBeVisible();
  await widget(page).getByRole("button", { name: "Confirm and see my package" }).click();

  // Email gate: the package isn't shown until the code is verified.
  await widget(page).getByLabel("Your email").fill(email);
  await widget(page).getByRole("button", { name: "Send me a code" }).click();
  await widget(page).getByLabel("Code").fill(await latestCode(email));
  await widget(page).getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByRole("heading", { name: "Your package is ready" })).toBeVisible();

  // The package: one line per area from the sample pros, reasons from the brief, $0 fee and the promise.
  await page.getByRole("link", { name: "See my package" }).click();
  await expect(page.getByRole("heading", { name: "Made for Myra" })).toBeVisible();
  await expect(page.getByText("Demo: these are sample pros")).toBeVisible();
  await expect(page.getByText("Eggless, as you asked")).toBeVisible();
  await expect(page.locator(".pkg-row", { hasText: "MastiPop fee" })).toContainText("$0");
  await expect(page.getByText("You pay what pros charge. No MastiPop fees for you.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your party so far" }).getByRole("listitem").first()).toContainText("Plan");
  const total = await page.locator(".pkg-sum dd").textContent();
  const decor = page.locator(".pkg-line", { hasText: "Decor" });
  await decor.getByRole("button", { name: /other choice/ }).click();
  await decor.getByRole("button", { name: /^Choose / }).first().click();
  await expect(page.locator(".pkg-sum dd")).not.toHaveText(total ?? "");
  // The host never sees a pro's name (hard rule 5).
  await expect(page.locator("main")).not.toContainText(/Balloon Bloom|Marigold|Sweet Crumbs|Cake Story|Slime Lab|Gift Garden|Magic Max/);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/plan");

  // "Plan another party" starts a fresh plan in the same browser.
  await page.getByRole("link", { name: "Plan another party" }).click();
  await expect(page.getByText("First: is your venue booked?").last()).toBeVisible();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(widget(page).getByRole("button", { name: "Not yet" })).toBeVisible();

  const [b] = await sql`
    select b.venue_status, b.zip, b.theme, b.budget_cents, b.intake_completed_at is not null as done, h.email
    from bookings b join hosts h on h.id = b.host_id where h.email = ${email} order by b.created_at limit 1`;
  expect(b).toMatchObject({ venue_status: "tentative", zip: "94538", theme: "Dinosaurs", budget_cents: 150000, done: true, email });
  const [cake] = await sql`select b.brief->'cake' as cake, b.brief->'activities'->'ranked' as ranked from bookings b join hosts h on h.id = b.host_id where h.email = ${email} order by b.created_at limit 1`;
  expect(cake.cake).toEqual({ style: "theme", flavours: ["chocolate"], diet: ["eggless"] });
  expect(cake.ranked).toHaveLength(3);
  expect(cake.ranked[2]).toMatchObject({ name: "Puppet theatre", source: "host" });
  expect(cake.ranked[1]).toMatchObject({ source: "mia" });
  const events = await sql`select event from funnel_events f join bookings b on b.id = f.booking_id join hosts h on h.id = b.host_id where h.email = ${email}`;
  const names = events.map((e) => e.event);
  for (const ev of ["intake_start", "intake_step", "venue_help_shown", "venue_tentative", "intake_early_save", "theme_ideas_shown", "activity_ideas_shown", "package_gate_shown", "package_gate_verified", "intake_complete"]) {
    expect(names, ev).toContain(ev);
  }
});

test("the package page without a finished plan sends the host to Mia", async ({ page }) => {
  await page.goto("/plan/package");
  await expect(page.getByRole("heading", { name: "Let's plan your party first" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan with Mia" })).toHaveAttribute("href", "/plan");
});

test("the chat opens with the party flags", async ({ page }) => {
  await page.goto("/plan");
  const flags = page.getByRole("region", { name: "Your party so far" });
  await expect(flags.getByRole("listitem")).toHaveText([/Plan.*1 of 13/, /Package/, /Pros/, /Book.*Pay 20%/, /Invite.*After you book/]);
  await expect(flags.getByRole("listitem").first()).toHaveAttribute("aria-current", "step");
});

test("all five flags fit on a 360 px phone, labels not cut off", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/plan");
  const flags = page.getByRole("region", { name: "Your party so far" });
  await expect(flags.getByRole("listitem")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  for (const label of await flags.locator(".garland-label").all()) {
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  if (process.env.SHOT_DIR) await flags.screenshot({ path: `${process.env.SHOT_DIR}/flags-360.png` });
});

test("the chat page has no serious accessibility problems", async ({ page }) => {
  await page.goto("/plan");
  await expect(page.getByText("First: is your venue booked?")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("the chat page works at 360 px with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/plan");
  await expect(page.getByText("First: is your venue booked?")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});

test("a date under the minimum notice is refused with the reason", async ({ page }) => {
  await page.goto("/plan");
  await widget(page).getByRole("button", { name: "Yes, it's booked" }).click();
  await widget(page).getByLabel("Venue address").fill("1 Park Ave, Fremont");
  await widget(page).getByRole("button", { name: "Save venue" }).click();
  await widget(page).getByRole("button", { name: "Birthday" }).click();
  await page.evaluate(() => document.getElementById("party-date")?.removeAttribute("min"));
  await widget(page).getByLabel("Party date").fill(inDays(3));
  await widget(page).getByRole("button", { name: "Morning" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "days' notice" })).toBeVisible();
});

test("baby shower theme ideas come straight away, with no birthday-child questions", async ({ page }) => {
  await page.goto("/plan?new=1");
  await widget(page).getByRole("button", { name: "Yes, it's booked" }).click();
  await widget(page).getByLabel("Venue address").fill("1 Park Ave, Milpitas");
  await widget(page).getByRole("button", { name: "Save venue" }).click();
  await widget(page).getByRole("button", { name: "Baby shower" }).click();
  await widget(page).getByLabel("Party date").fill(inDays(30));
  await widget(page).getByRole("button", { name: "Evening" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Skip" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Give me ideas" }).click();
  await expect(widget(page).getByRole("button", { name: /Baby in bloom/ })).toBeVisible();
  await expect(widget(page).getByLabel("Birthday child's name")).toHaveCount(0);
});

test("clicking anywhere in the date box opens the calendar", async ({ page }) => {
  await page.goto("/plan?new=1");
  await widget(page).getByRole("button", { name: "Yes, it's booked" }).click();
  await widget(page).getByLabel("Venue address").fill("1 Park Ave, Fremont");
  await widget(page).getByRole("button", { name: "Save venue" }).click();
  const box = widget(page).getByLabel("Party date");
  await box.evaluate((el: HTMLInputElement) => {
    (window as unknown as { pickerOpened: boolean }).pickerOpened = false;
    el.showPicker = () => {
      (window as unknown as { pickerOpened: boolean }).pickerOpened = true;
    };
  });
  await box.click({ position: { x: 20, y: 10 } });
  expect(await page.evaluate(() => (window as unknown as { pickerOpened: boolean }).pickerOpened)).toBe(true);
});
