// Host intake end to end (flow 02 + flow 06 email gate), with the scripted Mia (MIA_PROVIDER=scripted):
// venue not booked → venues found → tentative pick → … → summary → email code → "being prepared".
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());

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
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByRole("button", { name: "Theme-based" }).click();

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
  await expect(page.getByRole("heading", { name: "Your package is being prepared" })).toBeVisible();

  const [b] = await sql`
    select b.venue_status, b.zip, b.theme, b.budget_cents, b.intake_completed_at is not null as done, h.email
    from bookings b join hosts h on h.id = b.host_id where h.email = ${email}`;
  expect(b).toMatchObject({ venue_status: "tentative", zip: "94538", theme: "Dinosaurs", budget_cents: 150000, done: true, email });
  const events = await sql`select event from funnel_events f join bookings b on b.id = f.booking_id join hosts h on h.id = b.host_id where h.email = ${email}`;
  const names = events.map((e) => e.event);
  for (const ev of ["intake_start", "intake_step", "venue_help_shown", "venue_tentative", "intake_early_save", "theme_ideas_shown", "package_gate_shown", "package_gate_verified", "intake_complete"]) {
    expect(names, ev).toContain(ev);
  }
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
