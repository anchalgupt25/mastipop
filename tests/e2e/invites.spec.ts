// Golden path 5 (flow 04): a booked parent approves Mia's invite and shares the link; a guest
// opens it with no login, RSVPs with adults, kids and allergies, sees the address only after; the
// parent sees the headcount with adults and kids apart, plus the guest's note.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
const made: string[] = [];
test.afterAll(async () => {
  for (const id of made) await sql`delete from invites where booking_id = ${id}`;
  await sql.end();
});

const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** A booked party for this browser, with a booked venue. */
async function bookedParty(page: Page) {
  const date = inDays(45);
  const brief = {
    venue_status: "booked",
    venue_pick: { name: "Lakeview Clubhouse", source_url: "https://example.com/venue" },
    venue: { address: "4567 Hidden Grove Rd, Fremont, CA", parking: "Behind the building" },
    zip: "94538",
    occasion: "birthday",
    date,
    time_of_day: "afternoon",
    kids: 15,
    adults: 20,
    theme: "Pastel jungle",
    child: { names: ["Aarav"], age_turning: 5 },
  };
  const [h] = await sql`insert into hosts (email) values (${`invite-${Date.now()}@example.com`}) returning id`;
  const [b] = await sql`
    insert into bookings (host_id, brief, zip, party_date, venue_status, kids, adults, theme, time_of_day, state, intake_completed_at, booked_at)
    values (${h.id}, ${sql.json(brief)}, '94538', ${date}, 'booked', 15, 20, 'Pastel jungle', 'afternoon', 'BOOKED', now(), now()) returning id`;
  const [s] = await sql`insert into intake_sessions (booking_id, host_id) values (${b.id}, ${h.id}) returning id`;
  await page.context().addCookies([{ name: "mp_intake", value: s.id, url: "http://localhost:3100" }]);
  made.push(b.id);
  return b.id as string;
}

test("invite: approve, share, guest RSVPs, parent sees who's coming", async ({ page, browser }) => {
  await bookedParty(page);

  // My party points to the invite.
  await page.goto("/plan/party");
  await page.getByRole("link", { name: "Make my invite" }).click();
  await expect(page.getByRole("heading", { name: "Your invite", exact: true })).toBeVisible();
  const card = page.getByRole("article", { name: "Invite" });
  await expect(card.getByRole("heading", { name: "Aarav turns 5" })).toBeVisible();
  await expect(card).toContainText("Pastel jungle party");
  await expect(card).toContainText("3 pm to 5:30 pm");
  await expect(card).toContainText("Lakeview Clubhouse · Fremont");

  // Sharing is off until the design is approved.
  await expect(page.getByRole("button", { name: "Send on WhatsApp" })).toBeDisabled();
  await page.getByLabel("From").fill("With love, the Gupta family");
  await page.getByRole("radio", { name: "Mint" }).click();
  await expect(card).toContainText("With love, the Gupta family");
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  await page.getByRole("button", { name: "Looks good. Approve my invite" }).click();
  await expect(page.getByText("Your invite is ready to share.")).toBeVisible();
  const wa = page.getByRole("link", { name: "Send on WhatsApp" });
  await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=.*Aarav%20turns%205.*%2Fp%2F/);
  const url = (await page.locator(".inv-url").textContent())!;
  const path = new URL(url).pathname;
  expect(path).toMatch(/^\/p\/[A-Za-z0-9_-]{22}$/);

  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/inv-1-host.png`, fullPage: true });
  // A guest, in their own browser, with no login.
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(path);
  await expect(guest.getByRole("heading", { name: "Aarav turns 5" })).toBeVisible();
  expect(await guest.content()).not.toContain("Hidden Grove");
  await expect(guest.getByText(/\$/)).toHaveCount(0);
  const guestA11y = await new AxeBuilder({ page: guest }).analyze();
  expect(guestA11y.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

  if (process.env.SHOT_DIR) await guest.screenshot({ path: `${process.env.SHOT_DIR}/inv-2-guest.png`, fullPage: true });
  await guest.getByRole("button", { name: "Yes, we'll be there" }).click();
  await guest.getByLabel("Your name").fill("Priya");
  await guest.getByRole("button", { name: "More adults" }).click();
  await guest.getByRole("button", { name: "More kids" }).click();
  await guest.getByLabel("Any allergies or diet needs?").fill("Nut allergy");
  await guest.getByLabel("A note for the family (optional)").fill("Can't wait to see Aarav");
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByRole("heading", { name: "You're going" })).toBeVisible();
  await expect(guest.getByText("4567 Hidden Grove Rd, Fremont, CA")).toBeVisible();
  await expect(guest.getByText("Priya: 2 adults and 1 kid")).toBeVisible();
  await expect(guest.getByRole("link", { name: "Add to calendar" })).toBeVisible();

  // The guest comes back and changes their reply; it stays one reply.
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "You're going" })).toBeVisible();
  await guest.getByRole("button", { name: "Change my RSVP" }).click();
  await guest.getByRole("button", { name: "More kids" }).click();
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByText("Priya: 2 adults and 2 kids")).toBeVisible();

  // A second guest can't come.
  const other = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await other.goto(path);
  await other.getByRole("button", { name: "Can't make it" }).click();
  await other.getByLabel("Your name").fill("Ravi");
  await other.getByRole("button", { name: "Send RSVP" }).click();
  await expect(other.getByRole("heading", { name: "Thanks for letting them know" })).toBeVisible();
  expect(await other.content()).not.toContain("Hidden Grove");

  // The parent's list: adults and kids apart, allergies and notes.
  await page.reload();
  const tile = (words: string) => page.locator(".inv-tile", { hasText: words });
  await expect(tile("kids coming").locator("strong")).toHaveText("2");
  await expect(tile("adults coming").locator("strong")).toHaveText("2");
  await expect(tile("can't make it").locator("strong")).toHaveText("1");
  await expect(page.locator(".inv-notes", { hasText: "Allergies and diet" })).toContainText("Priya: Nut allergy");
  await expect(page.locator(".inv-notes", { hasText: "Notes from guests" })).toContainText("Can't wait to see Aarav");

  // The parent adds a guest who replied on WhatsApp.
  await page.getByText("Add a guest who replied another way").click();
  const add = page.locator("details", { hasText: "Add a guest who replied another way" });
  await add.getByLabel("Name").fill("Nani");
  await add.getByRole("button", { name: "Fewer kids" }).click();
  await add.getByRole("button", { name: "Add to my list" }).click();
  await expect(page.getByText("Guest list updated.")).toBeVisible();
  if (process.env.SHOT_DIR) {
    await guest.screenshot({ path: `${process.env.SHOT_DIR}/inv-3-guest-going.png`, fullPage: true });
    await page.getByRole("heading", { name: "Who's coming" }).scrollIntoViewIfNeeded();
    await page.locator("section", { has: page.getByRole("heading", { name: "Who's coming" }) }).screenshot({ path: `${process.env.SHOT_DIR}/inv-4-host-rsvps.png` });
  }
  await expect(tile("adults coming").locator("strong")).toHaveText("3");

  // My party shows the count.
  await page.goto("/plan/party");
  await expect(page.getByText("2 kids and 3 adults coming so far")).toBeVisible();

  // Works at 360 px.
  await guest.setViewportSize({ width: 360, height: 780 });
  const overflow = await guest.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("a wrong or old invite link says so", async ({ page }) => {
  await page.goto("/p/not-a-real-invite-link-000");
  await expect(page.getByRole("heading", { name: "This invite link isn't working" })).toBeVisible();
});

test("send each guest their own link: the host sees who opened and who replied", async ({ page, browser }) => {
  await bookedParty(page);
  await page.goto("/plan/invite");
  const sends = page.locator("section", { has: page.getByRole("heading", { name: "Send each guest their own link" }) });
  await expect(sends.getByText("Recommended")).toBeVisible();

  // Add guests before approving: the list fills, sending waits for approval.
  await sends.getByLabel("Guest's name").fill("Meera Rao");
  await sends.getByLabel("Their WhatsApp or mobile number").fill("(408) 555-0101");
  await sends.getByRole("button", { name: "Add guest" }).click();
  await expect(sends.getByText("(408) 555-0101")).toBeVisible();
  await sends.getByLabel("Guest's name").fill("Karan");
  await sends.getByLabel("Their WhatsApp or mobile number").fill("555-0102");
  await sends.getByRole("button", { name: "Add guest" }).click();
  await expect(page.getByText(/Please check the number/)).toBeVisible();
  await sends.getByLabel("Their WhatsApp or mobile number").fill("+91 98765 43210");
  await sends.getByLabel("Guest's name").fill("Karan");
  await sends.getByRole("button", { name: "Add guest" }).click();
  await expect(sends.getByText("+919876543210")).toBeVisible();
  await expect(sends.getByRole("button", { name: "Send on WhatsApp" }).first()).toBeDisabled();

  await page.getByRole("button", { name: "Looks good. Approve my invite" }).click();
  await expect(page.getByText("Your invite is ready to share.")).toBeVisible();
  const toMeera = sends.getByRole("link", { name: "Send on WhatsApp to Meera Rao" });
  const href = (await toMeera.getAttribute("href"))!;
  expect(href).toMatch(/^https:\/\/wa\.me\/14085550101\?text=Hi%20Meera!%20Aarav%20turns%205/);
  expect(await sends.getByRole("link", { name: "Not on WhatsApp? Text instead, to Karan" }).getAttribute("href")).toMatch(/^sms:\+919876543210\?&body=Hi%20Karan!/);
  // Tapping Send opens WhatsApp in a new tab (closed here) and marks Meera as sent.
  const [popup] = await Promise.all([page.waitForEvent("popup").catch(() => null), toMeera.click()]);
  await popup?.close();
  await expect(sends.getByText("Sent, not opened")).toBeVisible();
  await expect(sends.getByText("0 of 2 replied · 1 waiting for a reply · 1 to send")).toBeVisible();
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  if (process.env.SHOT_DIR) await sends.screenshot({ path: `${process.env.SHOT_DIR}/inv-5-guests.png` });

  // Meera opens her own link: her name is ready, and her reply lands on her row.
  const link = new URL(decodeURIComponent(href.split("text=")[1]).match(/https?:\/\/\S+/)![0]);
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await guest.goto(`${link.pathname}${link.search}`);
  await expect(guest.getByRole("heading", { name: "Aarav turns 5" })).toBeVisible();
  await page.reload();
  await expect(sends.getByText("Opened, no reply yet")).toBeVisible();
  await guest.getByRole("button", { name: "Yes, we'll be there" }).click();
  await expect(guest.getByLabel("Your name")).toHaveValue("Meera Rao");
  await guest.getByRole("button", { name: "Send RSVP" }).click();
  await expect(guest.getByRole("heading", { name: "You're going" })).toBeVisible();
  await page.reload();
  await expect(sends.locator(".inv-guest", { hasText: "Meera Rao" })).toContainText("Coming");
  await expect(sends.getByText("1 of 2 replied")).toBeVisible();
  await expect(page.locator(".inv-tile.big").first()).toContainText("0");
});
