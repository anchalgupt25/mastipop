// Vendor onboarding end to end (flow 05, golden path 2 up to Submit; the founder's /ops approval is
// slice 3), with the scripted Mia (MIA_PROVIDER=scripted) and codes read from the log, never sent.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
// The hourly send limit per IP would otherwise block repeat runs from this computer.
test.beforeAll(async () => {
  await sql`delete from vendor_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});
/** Tests that send several codes get their own pretend address, so they don't share the hourly limit. */
const ownAddress = () => ({ "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });

const widget = (page: Page) => page.getByRole("region", { name: "Your answer" });
const uniquePhone = () => `555${String(Date.now()).slice(-7)}`;
const jpeg = (seed: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 200 }, (_, i) => (seed * 17 + i) % 256)]);

/** Steps 0 to 1b: a line about their parties, what matters to them, then what they offer and have done. */
async function throughOpening(page: Page, chip = "Decoration", specialty = "Balloon garlands and arches", early = `early${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`) {
  await widget(page).getByRole("button", { name: "3 to 10 years" }).click();
  // Step 0e: their email, right after the years (saved unconfirmed; the code comes at step 3e).
  await widget(page).getByLabel("Email").fill(early);
  await widget(page).getByRole("button", { name: "Save my progress" }).click();
  await widget(page).getByRole("button", { name: "More bookings" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: chip, exact: true }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: specialty }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Kids' birthdays" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
}

/** Step 2 (founder 2026-12-04): Instagram, no website, prices made together. */
async function workOnline(page: Page, handle = "@example.balloons") {
  await widget(page).getByLabel("Instagram handle").fill(handle);
  await widget(page).getByRole("button", { name: "Save" }).click();
  await widget(page).getByRole("button", { name: "No website" }).click();
  await widget(page).getByRole("button", { name: "Not yet, let's make one together" }).click();
}

async function latestCode(to: string) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select body, subject from messages where to_address = ${to} and template = 'signin_code' order by created_at desc limit 1`;
    if (row) return String(row.subject ?? row.body).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

/** The newest code sent to `to` that isn't `previous` (two codes can land within the same second). */
async function newCode(to: string, previous: string | null) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select body, subject from messages where to_address = ${to} and template = 'signin_code' order by created_at desc limit 1`;
    const code = row ? String(row.subject ?? row.body).match(/\d{6}/)![0] : null;
    if (code && code !== previous) return code;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no new code sent");
}

/**
 * Flow 05 "Your photos" after submitting (founder 2026-12-08): remove one (asked first, 44 px buttons),
 * add a new one back, and the founder's thread notes the change.
 */
async function photosAfterSubmit(page: Page, phone: string) {
  await page.getByRole("button", { name: /Your photos \(3\)/ }).click();
  const panel = page.getByRole("region", { name: "Your photos" });
  const remove = panel.getByRole("button", { name: "Remove photo 2" });
  const box = await remove.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await remove.click();
  await expect(panel.getByText("Remove this photo?")).toBeVisible();
  const yes = panel.getByRole("button", { name: "Yes, remove" });
  expect((await yes.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await yes.click();
  await expect(panel.getByRole("img")).toHaveCount(2);
  // Their Instagram page counts as proof of work, so two photos is fine here: no "too few" note.
  await expect(page.getByText("That leaves 2 photos")).toHaveCount(0);
  // Replace it: the own-work tick is still required for any new upload.
  await expect(panel.getByRole("button", { name: "Add photos" })).toBeDisabled();
  await panel.getByLabel(/own work/).check();
  await panel.locator("#photo-files-manage").setInputFiles([{ name: "new.jpg", mimeType: "image/jpeg", buffer: jpeg(9) }]);
  await expect(panel.getByRole("img")).toHaveCount(3);
  await noSeriousA11y(page);
  await panel.getByRole("button", { name: "Done with photos" }).click();
  const files = await sql`select count(*)::int n from portfolio_items p join vendors v on v.id = p.vendor_id where v.phone = ${phone}`;
  expect(files[0].n).toBe(3);
  const notes = await sql`select n.kind from vendor_review_notes n join vendors v on v.id = n.vendor_id where v.phone = ${phone} and n.author = 'pro'`;
  expect(notes.map((r) => r.kind)).toEqual(["photos"]);
}

async function noSeriousA11y(page: Page) {
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
}

test("opening /pro saves nothing; the first answer starts the profile", async ({ page, context }) => {
  // Link previews, new browsers and crawlers used to leave a blank "No name yet" pro on every visit.
  await page.goto("/pro");
  await expect(page.locator(".bubble.mia").getByText("How long have you been making parties special?", { exact: false })).toBeVisible();
  await page.reload();
  await expect(widget(page).getByRole("button", { name: "3 to 10 years" })).toBeVisible();
  expect((await context.cookies()).some((c) => c.name === "mp_vendor")).toBe(false);

  await widget(page).getByRole("button", { name: "3 to 10 years" }).click();
  await expect(widget(page).getByLabel("Email")).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "mp_vendor");
  expect(cookie).toBeTruthy();
  await expect(page.locator(".bubble.mia").first()).toContainText("How long have you been making parties special?");
});

test("the first screen is a warm welcome and one question, never a checklist", async ({ page }) => {
  await page.goto("/pro");
  await expect(page.locator(".bubble.mia").getByText("How long have you been making parties special?", { exact: false })).toBeVisible();
  await expect(widget(page).getByRole("button")).toHaveText(["Just getting started", "1 to 3 years", "3 to 10 years", "More than 10 years"]);
  await expect(page.getByLabel("Message Mia")).toBeVisible();
  // A short, finite sign-up: "Step 1 of 5" with five segments, and Mia's face beside her words.
  await expect(page.locator(".vsteps").getByText("Step 1 of 5")).toBeVisible();
  await expect(page.locator(".vsteps")).toContainText("About you");
  await expect(page.locator(".vsteps-bar li")).toHaveCount(5);
  await expect(page.locator(".mia-line .mia-av").first()).toBeVisible();
  // Up front: how it works, what MastiPop keeps, how they're paid, and the 5 short steps.
  const intro = page.getByRole("region", { name: "How MastiPop works for pros" });
  await expect(intro).toContainText("Free to join");
  // The founding-pro offer closed on 2026-12-07; from 2026-12-14 every pro pays 10% (20% was reversed the same day).
  await expect(intro).not.toContainText("Founding pros");
  await expect(intro).toContainText("MastiPop keeps 10% for bringing you confirmed orders. MastiPop sets the price to the family.");
  await expect(intro).toContainText("by Zelle: a 20% deposit within 24 hours of booking, the rest on party day");
  await expect(intro).toContainText("5 short steps, about 10 minutes");
  await expect(intro.getByRole("listitem").filter({ hasText: /^(About you|Your best work|Your prices|Where and when|Last details)$/ })).toHaveCount(5);
  await noSeriousA11y(page);
});

test("old /vendor links land on /pro, and the page never says vendor", async ({ page }) => {
  await page.goto("/vendor");
  await expect(page).toHaveURL(/\/pro$/);
  await expect(page.locator(".bubble.mia").getByText("talented pros like you", { exact: false })).toBeVisible();
  await expect(page.getByText(/vendor/i)).toHaveCount(0);
  expect(await page.title()).toBe("MastiPop Pros");
  await page.goto("/vendor/signin");
  await expect(page).toHaveURL(/\/pro\/signin$/);
});

test("the opening: story, what matters, what they offer, then what they've done", async ({ page }) => {
  await page.goto("/pro");
  // Everything is a tap; typing is optional. A line typed early on becomes their story and starts their bio.
  await widget(page).getByRole("button", { name: "More than 10 years" }).click();
  await page.getByLabel("Message Mia").fill("I do full venue decor for birthdays.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  // Their email right after the years; typed in the chat, it's saved just like the form.
  await expect(widget(page).getByLabel("Email")).toBeVisible();
  const openingEmail = `opening${Date.now()}@example.com`;
  await page.getByLabel("Message Mia").fill(`It's ${openingEmail}`);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(widget(page).getByRole("button", { name: "Filling quieter weeks" })).toBeVisible();
  await widget(page).getByRole("button", { name: "Bigger, more creative parties" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(widget(page).getByRole("button", { name: "Activities and games" })).toBeVisible();
  await widget(page).getByRole("button", { name: "Decoration", exact: true }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".bubble.mia").last()).toContainText("balloons, flowers, or a mix");
  const done = widget(page).getByRole("group", { name: "What you've done" });
  await done.getByRole("button", { name: "Full venue decor" }).click();
  await done.getByRole("button", { name: "Entrance and welcome boards" }).click();
  // Then, from the rest of the list, what they'd love to try.
  await widget(page).getByRole("group", { name: /love to try/ }).getByRole("button", { name: "Mandap and stage decor" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: /Indian festivals/ }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(widget(page).getByLabel("Instagram handle")).toBeVisible();
  const [v] = await sql`select v.experience, v.story, v.bio, v.motivations, v.events_done, s.specialties, s.want_to_try from vendors v join vendor_services s on s.vendor_id = v.id where v.sheet_id is null and (v.contact_email = ${openingEmail} or v.email = ${openingEmail}) order by v.created_at desc limit 1`;
  expect(v).toEqual({
    experience: "10_plus",
    story: "I do full venue decor for birthdays.",
    bio: "I do full venue decor for birthdays.",
    motivations: ["creative_parties"],
    events_done: ["indian_festivals"],
    specialties: ["full_venue", "entrance_boards"],
    want_to_try: ["mandap_stage"],
  });
  await noSeriousA11y(page);
});

test("activities: ages for each one, right after picking them; a range can't start below the safe age; changeable later", async ({ page }) => {
  await page.goto("/pro");
  await widget(page).getByRole("button", { name: "3 to 10 years" }).click();
  await widget(page).getByLabel("Email").fill(`ages${Date.now()}@example.com`);
  await widget(page).getByRole("button", { name: "Save my progress" }).click();
  await widget(page).getByRole("button", { name: "More bookings" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Activities and games", exact: true }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  const done = widget(page).getByRole("group", { name: "What you've done" });
  await done.getByRole("button", { name: "Slime making" }).click();
  await done.getByRole("button", { name: "Magic shows" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Step 1d, one activity at a time, with the warm reason for doing every one.
  await expect(widget(page).getByRole("heading", { name: /Slime making/ })).toBeVisible();
  await expect(page.locator(".bubble.mia").last()).toContainText("2-year-old");
  await expect(widget(page).getByRole("button", { name: "Save ages" })).toBeDisabled();
  await widget(page).getByRole("group", { name: "Youngest age it's safe for" }).getByRole("button", { name: "4", exact: true }).click();
  // The best range starts at the safe age and can't go below it.
  await expect(widget(page).locator("#slime-making-from")).toHaveText("4");
  await expect(widget(page).getByRole("button", { name: "From: younger" })).toBeDisabled();
  await widget(page).getByRole("button", { name: "From: older" }).click();
  await expect(widget(page).locator("#slime-making-from")).toHaveText("5");
  await expect(widget(page).locator("#slime-making-to")).toHaveText("8");
  await widget(page).getByRole("button", { name: "To: older" }).click();
  for (const b of await widget(page).getByRole("button").all()) {
    if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await noSeriousA11y(page);
  await widget(page).getByRole("button", { name: "Save ages" }).click();
  // Said back in the chat as their own line; Mia reads the same words from their draft.
  await expect(page.locator(".bubble.me").last()).toContainText("Slime making: safe from 4, best for 5 to 9.");

  // Next activity; skipping is fine and says why ages help.
  await expect(widget(page).getByRole("heading", { name: /Magic shows/ })).toBeVisible();
  await widget(page).getByRole("button", { name: "Skip this one for now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2-year-old" })).toBeVisible();

  // Step 1t, once for activities: can they bring kids' tables and chairs, and does it cost more.
  await expect(page.locator(".bubble.mia").last()).toContainText("kids' tables and chairs");
  await widget(page).getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.locator(".bubble.mia").last()).toContainText("change your price");
  await widget(page).getByRole("button", { name: "Costs more" }).click();
  await expect(widget(page).getByRole("button", { name: "Kids' birthdays" })).toBeVisible();
  const [seat] = await sql`select s.venue_needs from vendor_services s join vendors v on v.id = s.vendor_id where v.sheet_id is null and s.category = 'activity' order by v.created_at desc limit 1`;
  expect(seat.venue_needs).toEqual({ kids_seating: "pro_brings", seating_costs_more: true });

  const [s] = await sql`select s.activity_ages from vendor_services s join vendors v on v.id = s.vendor_id where v.sheet_id is null and s.category = 'activity' order by v.created_at desc limit 1`;
  expect(s.activity_ages).toEqual({ slime: { safe_min: 4, best_min: 5, best_max: 9 }, magic: null });

  // Later: Activity ages, to see and change them (like photos).
  await page.getByRole("button", { name: /Activity ages \(2\)/ }).click();
  await expect(page.getByText("Safe from 4. Best for 5 to 9.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add ages for Magic shows" }).click();
  await page.getByRole("group", { name: "Youngest age it's safe for" }).getByRole("button", { name: "3", exact: true }).click();
  await page.getByRole("button", { name: "Save ages for magic shows" }).click();
  await expect(page.getByText("Safe from 3. Best for 3 to 7.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Done with ages" }).click();
  const [s2] = await sql`select s.activity_ages from vendor_services s join vendors v on v.id = s.vendor_id where v.sheet_id is null and s.category = 'activity' order by v.created_at desc limit 1`;
  expect(s2.activity_ages.magic).toEqual({ safe_min: 3, best_min: 3, best_max: 7 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("an activity pro who brings kids' tables and chairs for more keeps both prices", async ({ page }) => {
  test.setTimeout(120_000);
  const local = uniquePhone();
  const email = `seats${Date.now()}@example.com`;
  await page.goto("/pro");
  await widget(page).getByRole("button", { name: "3 to 10 years" }).click();
  await widget(page).getByLabel("Email").fill(email);
  await widget(page).getByRole("button", { name: "Save my progress" }).click();
  await widget(page).getByRole("button", { name: "More bookings" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Activities and games", exact: true }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("group", { name: "What you've done" }).getByRole("button", { name: "Slime making" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("group", { name: "Youngest age it's safe for" }).getByRole("button", { name: "4", exact: true }).click();
  await widget(page).getByRole("button", { name: "Save ages" }).click();
  await widget(page).getByRole("button", { name: "Yes", exact: true }).click();
  await widget(page).getByRole("button", { name: "Costs more" }).click();
  await widget(page).getByRole("button", { name: "Kids' birthdays" }).click();
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await workOnline(page, "@example.slime");
  await widget(page).getByLabel("Your name").fill("Asha Kumar");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByLabel("City").fill("San Jose");
  await widget(page).getByLabel("Home ZIP").fill("95123");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByLabel("Mobile number").fill(local);
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByRole("button", { name: "Send me a code" }).click();
  await widget(page).getByLabel("6-digit code").fill(await latestCode(email));
  await widget(page).getByRole("button", { name: "Confirm" }).click();
  await widget(page).getByLabel(/A line about your work/).fill("Slime stations for kids' parties.");
  await widget(page).getByRole("button", { name: "Looks good" }).click();
  await widget(page).getByLabel(/own work/).check();
  await widget(page)
    .locator("#photo-files")
    .setInputFiles([4, 5, 6].map((i) => ({ name: `slime${i}.jpg`, mimeType: "image/jpeg", buffer: jpeg(i + 40) })));

  // Prices: the extra for tables and chairs is asked on each activity price, in dollars, kept in cents.
  await expect(widget(page).getByLabel("Activity")).toBeVisible();
  await widget(page).getByLabel("Activity").fill("Slime party");
  await widget(page).getByLabel("How you charge").selectOption("flat");
  await widget(page).getByLabel("Price ($)").fill("300");
  await expect(widget(page).getByRole("button", { name: "Add activity" })).toBeDisabled();
  await widget(page).getByLabel("Extra when you bring kids' tables and chairs ($)").fill("50");
  await widget(page).getByRole("button", { name: "Add activity" }).click();
  await expect(widget(page).getByText("$300 flat; $350 with kids' tables and chairs")).toBeVisible();
  await widget(page).getByRole("button", { name: "Confirm Slime party" }).click();
  await expect(widget(page).getByText("Confirmed")).toHaveCount(1);
  const [k] = await sql`select p.base_cents, p.seating_extra_cents from vendor_packages p join vendor_services s on s.id = p.service_id join vendors v on v.id = s.vendor_id where v.contact_email = ${email}`;
  expect(k).toEqual({ base_cents: 30000, seating_extra_cents: 5000 });

  // Changeable later, before sending: back to Same price clears the extra.
  await page.getByRole("button", { name: "Kids' tables and chairs: change" }).click();
  await page.getByRole("button", { name: "Same price" }).click();
  await expect(page.getByText("Can bring kids' tables and chairs, same price")).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(widget(page).getByText("$300 flat", { exact: true })).toBeVisible();
  await noSeriousA11y(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("@petalandpop typed at step 2 is saved as an Instagram link", async ({ page }) => {
  await page.goto("/pro");
  await throughOpening(page);
  await expect(widget(page).getByLabel("Instagram handle")).toBeVisible();
  await page.getByLabel("Message Mia").fill("@petalandpop");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  // Saved as their Instagram; next, their website.
  await expect(widget(page).getByLabel("Website")).toBeVisible();
  const [src] = await sql`select s.kind, s.url_or_file from vendor_sources s order by s.created_at desc limit 1`;
  expect(src).toMatchObject({ kind: "instagram", url_or_file: "https://www.instagram.com/petalandpop" });
});

test("a decorator completes the profile by chat alone and submits for review", async ({ page }) => {
  test.setTimeout(120_000);
  const local = uniquePhone();
  const phone = `+1${local}`;
  const email = `vendor${Date.now()}@example.com`;
  await page.goto("/pro");

  await throughOpening(page, undefined, undefined, email);
  await workOnline(page);

  await widget(page).getByLabel("Your name").fill("Meena Rao");
  await widget(page).getByLabel(/Business name/).fill("Example Balloons");
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByLabel("City").fill("Fremont");
  await widget(page).getByLabel("Home ZIP").fill("94538");
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // Mobile number: saved as typed, no text code in the pilot (the founder confirms it by a call).
  await widget(page).getByLabel("Mobile number").fill(local);
  await widget(page).getByRole("button", { name: "Continue" }).click();
  // Email code: the email they gave at the start is ready, one tap sends the code. Wrong code first,
  // then the right one. Still in About you.
  await expect(page.locator(".vsteps")).toContainText("Step 1 of 5");
  await expect(page.locator(".bubble.mia").last()).toContainText(`Now a quick code to ${email}`);
  await expect(widget(page).getByLabel("Email")).toHaveValue(email);
  await widget(page).getByRole("button", { name: "Send me a code" }).click();
  await expect(widget(page).getByText(`I emailed a 6-digit code to ${email}`, { exact: false })).toBeVisible();
  const code = await latestCode(email);
  await widget(page).getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await widget(page).getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator(".plan-error")).toHaveText(/isn't right/);
  await widget(page).getByLabel("6-digit code").fill(code);
  await widget(page).getByRole("button", { name: "Confirm" }).click();

  // On to the second of five stages.
  await expect(page.locator(".vsteps")).toContainText("Step 2 of 5");
  await expect(page.locator(".vsteps")).toContainText("Your best work");
  // Profile draft: editable, with a suggested display name.
  await expect(widget(page).getByLabel("Name clients see")).toHaveValue("Meena R.");
  await widget(page).getByLabel(/A line about your work/).fill("Balloon garlands and arches for kids' parties.");
  await widget(page).getByRole("button", { name: "Looks good" }).click();

  // Photos: the own-work tick is required.
  await expect(widget(page).getByRole("button", { name: "Add photos" })).toBeDisabled();
  await widget(page).getByLabel(/own work/).check();
  await widget(page)
    .locator("#photo-files")
    .setInputFiles([1, 2, 3].map((i) => ({ name: `work${i}.jpg`, mimeType: "image/jpeg", buffer: jpeg(i) })));

  // Past the photo step, "Your photos" is one tap away. Remove asks first; Keep it changes nothing.
  await expect(widget(page).getByLabel("What the setup is")).toBeVisible();
  await page.getByRole("button", { name: /Your photos \(3\)/ }).click();
  const panel = page.getByRole("region", { name: "Your photos" });
  await panel.getByRole("button", { name: "Remove photo 1" }).click();
  await expect(panel.getByText("Remove this photo?")).toBeVisible();
  await panel.getByRole("button", { name: "Keep it" }).click();
  await expect(panel.getByRole("img")).toHaveCount(3);
  await panel.getByRole("button", { name: "Done with photos" }).click();

  // Prices: two decor setups at one price each, confirmed by tap.
  for (const [name, price] of [["Classic garland", "320"], ["Garden arch", "380"]]) {
    await widget(page).getByLabel("What the setup is").fill(name);
    await widget(page).getByLabel("Price ($)").fill(price);
    await widget(page).getByRole("button", { name: "Add setup" }).click();
    await expect(widget(page).getByText(`$${price} flat`)).toBeVisible();
    await widget(page).getByRole("button", { name: `Confirm ${name}` }).click();
  }
  await expect(widget(page).getByText("Confirmed")).toHaveCount(2);
  await widget(page).getByRole("button", { name: "That's all my prices" }).click();

  // Travel fee: free inside Fremont, $20 outside.
  await widget(page).getByRole("button", { name: "Free in some cities, a fee outside" }).click();
  await widget(page).getByLabel("Fee outside those ($)").fill("20");
  await widget(page).getByRole("button", { name: "Save" }).click();

  await widget(page).getByRole("button", { name: "Milpitas" }).click();
  await widget(page).getByRole("button", { name: "Save" }).click();

  await widget(page).getByLabel("Full legal name (private)").fill("Meena Rao");
  await widget(page).getByRole("button", { name: "Save" }).click();

  await widget(page).getByLabel("I'm 18 or older").check();
  await widget(page).getByLabel("Text message").check();
  await widget(page).getByRole("button", { name: "Continue" }).click();

  // How they're paid: Zelle, same as their mobile.
  await expect(page.locator(".bubble.mia").last()).toContainText(/Is your Zelle the same as your mobile, \(555\) ••• /);
  await widget(page).getByRole("button", { name: "Yes, same number" }).click();

  // Terms in plain words, then a tap.
  await expect(widget(page).getByText(/your price minus MastiPop's 10% commission/)).toBeVisible();
  await expect(widget(page).getByText(/sets the price to the family/)).toBeVisible();
  await noSeriousA11y(page);
  await widget(page).getByRole("button", { name: "I agree" }).click();

  // Preview, then Submit.
  await expect(widget(page).getByLabel("How clients see you")).toBeVisible();
  await expect(widget(page).getByText("$320 flat")).toBeVisible();
  await widget(page).getByRole("button", { name: "Submit for review" }).click();
  await expect(widget(page).getByText(/looking at your profile now/)).toBeVisible();
  await expect(page.locator(".vsteps")).toContainText("Profile sent");
  await expect(page.locator(".vsteps-bar li.done")).toHaveCount(5);
  await photosAfterSubmit(page, phone);

  // Signing in again later, on another phone: straight back to "with the MastiPop team", no repeat questions.
  const again = await (await page.context().browser()!.newContext({ extraHTTPHeaders: ownAddress() })).newPage();
  await again.goto("/pro/signin");
  const before = await latestCode(email);
  await again.getByLabel("Email").fill(email);
  await again.getByRole("button", { name: "Send me a code" }).click();
  await again.getByLabel("6-digit code").fill(await newCode(email, before));
  await again.getByRole("button", { name: "Sign in" }).click();
  await expect(again.locator(".bubble.mia").getByText(/looking at your profile now/)).toBeVisible();
  await expect(again.locator(".vsteps")).toContainText("Profile sent");

  const [v] = await sql`select onboarding_state, display_name, travel_fee_rule, phone_verified_at, zelle from vendors where phone = ${phone}`;
  expect(v).toMatchObject({ zelle: phone, phone_verified_at: null, onboarding_state: "IN_REVIEW", display_name: "Meena R.", travel_fee_rule: { free_cities: ["Fremont"], fee_outside_cents: 2000 } });
  const pk = await sql`select p.price_rule, p.base_cents from vendor_packages p join vendor_services s on s.id = p.service_id join vendors v on v.id = s.vendor_id where v.phone = ${phone} order by p.base_cents`;
  expect(pk.map((r) => r.base_cents)).toEqual([32000, 38000]);
});

test("sign-in is by email while texts are off; an unknown email gets the same screen, then no blank profile", async ({ browser }) => {
  const page = await (await browser.newContext({ extraHTTPHeaders: ownAddress() })).newPage();
  await page.goto("/pro/signin");
  // An email box: a phone number can't be sent (the phone's own check), and the server refuses it too.
  await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
  await page.getByLabel("Email").fill(uniquePhone());
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText(/I texted|I emailed/)).toHaveCount(0);

  const email = `nobody${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText(/I emailed a 6-digit code to/)).toBeVisible();
  await noSeriousA11y(page);
  await page.getByLabel("6-digit code").fill(await newCode(email, null));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText(`I couldn’t find a MastiPop profile with ${email}.`, { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try another email" })).toBeVisible();
  expect(await sql`select id from vendors where lower(email) = ${email}`).toHaveLength(0);
});

test("a code from an earlier email still works after Resend (emails arrive late)", async ({ page }) => {
  test.setTimeout(90_000); // it waits out the Resend cooldown
  const email = `late${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
  const [v] = await sql`insert into vendors (contact_name, email, email_verified_at, onboarding_state, submitted_at) values ('Late Email Pro', ${email}, now(), 'IN_REVIEW', now()) returning id`;
  await page.goto("/pro/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  const first = await newCode(email, null);
  // They tap Resend before the first email arrives, then type the code from the first one.
  await expect(page.getByRole("button", { name: "Resend", exact: true })).toBeEnabled({ timeout: 35_000 });
  await page.getByRole("button", { name: "Resend", exact: true }).click();
  await newCode(email, first);
  await page.getByLabel("6-digit code").fill(first);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/pro$/);
  await sql`update vendors set removed_at = now() where id = ${v.id}`;
});

test("an emailed sign-in code: check spam or Promotions, Resend waits a moment, and too many codes says how long", async ({ browser }) => {
  test.setTimeout(90_000); // it waits out the Resend cooldown
  const page = await (await browser.newContext({ extraHTTPHeaders: ownAddress() })).newPage();
  const email = `signin${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
  await page.goto("/pro/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText(/I emailed a 6-digit code to/)).toBeVisible();
  await expect(page.getByText("Check your spam or Promotions folder for “Your MastiPop code”.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Resend in \d+s$/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Resend", exact: true })).toBeEnabled({ timeout: 35_000 });
  await noSeriousA11y(page);

  // Four more sends this hour reach the limit for this email (5); the next one says how long to wait.
  await sql`insert into vendor_codes (channel, destination, purpose, ip, created_at, expires_at)
    select 'email', ${email}, 'signin', '10.9.9.9', now() - interval '20 minutes', now() - interval '10 minutes' from generate_series(1, 4)`;
  await page.getByRole("button", { name: "Resend", exact: true }).click();
  await expect(page.locator(".plan-error")).toHaveText(/That's a lot of codes in a short time\. Please try again in 40 minutes\./);
  await expect(page.getByRole("link", { name: "Email the MastiPop team" })).toBeVisible();
});

test("works at 360 px wide with no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/pro");
  await expect(page.locator(".bubble.mia").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("no text code at sign-up: the number is saved, then an email code, then on to their profile", async ({ page }) => {
  const email = `pro${Date.now()}@example.com`;
  const local = uniquePhone();
  await page.goto("/pro");
  await throughOpening(page);
  // No Instagram or Facebook: a website is enough, and its prices count as the rate card.
  await widget(page).getByRole("button", { name: "I don't have Instagram or Facebook" }).click();
  await widget(page).getByLabel("Website").fill("not a site");
  await widget(page).getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".plan-error")).toHaveText(/website address/);
  await widget(page).getByLabel("Website").fill("ashaparties.com");
  await widget(page).getByRole("button", { name: "Save" }).click();
  await widget(page).getByRole("button", { name: "My website has my prices" }).click();
  await widget(page).getByLabel("Your name").fill("Asha Iyer");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByLabel("City").fill("Fremont");
  await widget(page).getByLabel("Home ZIP").fill("94538");
  await widget(page).getByRole("button", { name: "Continue" }).click();

  await widget(page).getByLabel("Mobile number").fill("12345");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".plan-error")).toHaveText(/10-digit number/);
  await widget(page).getByLabel("Mobile number").fill(local);
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await expect(widget(page).getByRole("button", { name: "Send me a code" })).toBeVisible();
  await widget(page).getByLabel("Email").fill(email);
  await widget(page).getByRole("button", { name: "Send me a code" }).click();
  await widget(page).getByLabel("6-digit code").fill(await latestCode(email));
  await widget(page).getByRole("button", { name: "Confirm" }).click();

  await expect(widget(page).getByLabel("Name clients see")).toBeVisible();
  await expect(page.locator(".vsteps")).toContainText("Step 2 of 5");
  const [v] = await sql`select phone_verified_at, email_verified_at from vendors where phone = ${`+1${local}`}`;
  expect(v.phone_verified_at).toBeNull();
  expect(v.email_verified_at).not.toBeNull();
  expect(await sql`select 1 from messages where to_address = ${`+1${local}`}`).toHaveLength(0);
});

test("a pro who leaves part-way and signs in again lands on the question they left, in the same stage", async ({ browser }) => {
  const local = uniquePhone();
  const page = await (await browser.newContext({ extraHTTPHeaders: ownAddress() })).newPage();
  await page.goto("/pro");
  await throughOpening(page);
  await workOnline(page);
  await widget(page).getByLabel("Your name").fill("Ravi Menon");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByLabel("City").fill("Fremont");
  await widget(page).getByLabel("Home ZIP").fill("94538");
  await widget(page).getByRole("button", { name: "Continue" }).click();
  const email = `ravi${Date.now()}@example.com`;
  await widget(page).getByLabel("Mobile number").fill(local);
  await widget(page).getByRole("button", { name: "Continue" }).click();
  await widget(page).getByLabel("Email").fill(email);
  await widget(page).getByRole("button", { name: "Send me a code" }).click();
  await widget(page).getByLabel("6-digit code").fill(await latestCode(email));
  await widget(page).getByRole("button", { name: "Confirm" }).click();
  await expect(widget(page).getByLabel("Name clients see")).toBeVisible();

  // Later, a different phone or browser: sign in, and pick up at the profile draft.
  const later = await (await browser.newContext({ extraHTTPHeaders: ownAddress() })).newPage();
  await later.goto("/pro/signin");
  const before = await latestCode(email);
  await later.getByLabel("Email").fill(email);
  await later.getByRole("button", { name: "Send me a code" }).click();
  await later.getByLabel("6-digit code").fill(await newCode(email, before));
  await later.getByRole("button", { name: "Sign in" }).click();
  await expect(later.getByRole("region", { name: "Your answer" }).getByLabel("Name clients see")).toBeVisible();
  await expect(later.locator(".vsteps")).toContainText("Step 2 of 5");
});
