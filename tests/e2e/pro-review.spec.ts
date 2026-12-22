// The founder's New pros board end to end (flow 09 "Vendor approvals"): a pro who sent their profile
// shows under Waiting for you; the founder asks for more; the pro signs in and answers in the app; the
// founder sees the answer and approves. Messages are read from the log, never sent.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());
test.beforeAll(async () => {
  await sql`delete from email_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
  await sql`delete from vendor_codes where ip in ('::1', '127.0.0.1', '::ffff:127.0.0.1', 'unknown')`;
});

async function latestCode(to: string, since: Date) {
  for (let i = 0; i < 20; i++) {
    const [row] = await sql`select body, subject from messages where to_address = ${to} and template = 'signin_code' and created_at > ${since} order by created_at desc limit 1`;
    if (row) return String(row.subject ?? row.body).match(/\d{6}/)![0];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no code sent");
}

async function opsSignIn(page: Page) {
  await page.goto("/ops/signin");
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Email").fill("ops-review@example.com");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill(await latestCode("ops-review@example.com", since));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Approved pros/ })).toBeVisible();
}

test("the founder asks a new pro for more, the pro answers in the app, and the founder approves", async ({ page, browser }) => {
  const tail = String(Date.now()).slice(-7);
  const phone = `+1555${tail}`;
  const name = `Review Pro ${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, business_name, city, categories, phone, phone_verified_at, email, email_verified_at, contact_channel, job_alerts_ok_at, onboarding_state, submitted_at, legal_name)
    values (${name}, 'E2E Balloons', 'Fremont', ${["decor"]}, ${phone}, now(), ${`pro${tail}@example.com`}, now(), 'sms', now(), 'IN_REVIEW', now(), ${name})
    returning id`;
  await sql`insert into vendor_sources (vendor_id, kind, url_or_file) values (${v.id}, 'instagram', 'https://www.instagram.com/e2e.balloons')`;

  // Founder: the pro is waiting, with dates and how to reach them.
  await opsSignIn(page);
  await page.getByRole("link", { name: "New pros" }).click();
  const waiting = page.locator("section", { has: page.getByRole("heading", { name: /Waiting for you/ }) });
  const row = waiting.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("Waiting for review");
  await expect(row).toContainText("Text");
  await row.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name: new RegExp(name) })).toBeVisible();
  // Earlier /ops pages stay mounted (hidden) after client navigation, so look inside this pro's header.
  const status = page.locator(".ops-bar", { has: page.getByRole("heading", { name: new RegExp(name) }) });
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((x) => x.impact === "serious" || x.impact === "critical")).toEqual([]);

  await page.getByRole("button", { name: "Page is theirs" }).click();
  await expect(page.getByText("Confirmed theirs by ops-review@example.com")).toBeVisible();
  // A ready-made message (its own WhatsApp template), shown before it goes.
  await page.getByLabel("More photos of their work").check();
  await expect(page.getByText("Could you add 2 or 3 more photos of parties you did yourself? A full setup works best.")).toBeVisible();
  await page.getByRole("button", { name: "Send by Text and email" }).click();
  await expect(status).toContainText("Asked for more");
  await expect(page.getByText("Sent by text and email", { exact: true })).toBeVisible();
  const [sms] = await sql`select body from messages where to_address = ${phone} and template = 'pro_ask_more_photos'`;
  expect(sms.body).toContain("Could you add 2 or 3 more photos of parties you did yourself?");

  // Pro: opens the link in the message on a phone that once started a blank sign-up. It asks them to
  // sign in (it doesn't start another new chat), then they answer in the app.
  const pro = await (await browser.newContext()).newPage();
  await pro.goto("/pro");
  await expect(pro.locator(".bubble.mia").first()).toBeVisible();
  const link = new URL(sms.body.match(/https?:\/\/\S+$/)![0]);
  await pro.goto(link.pathname);
  await expect(pro).toHaveURL(/\/pro\/signin$/);
  const since = new Date(Date.now() - 1000);
  // Sign-in is by email while texts are off (auth.vendor_signin_by_text).
  const [{ email }] = await sql`select email from vendors where phone = ${phone}`;
  await pro.getByLabel("Email").fill(email);
  await pro.getByRole("button", { name: "Send me a code" }).click();
  await pro.getByLabel("6-digit code").fill(await latestCode(email, since));
  await pro.getByRole("button", { name: "Sign in" }).click();
  await expect(pro.getByRole("heading", { name: "A question from the MastiPop team" })).toBeVisible();
  await expect(pro.getByText("Could you add 2 or 3 more photos of parties you did yourself? A full setup works best.")).toBeVisible();
  await pro.getByLabel("Your reply to the team").fill("Yes, here is one from a sangeet last month.");
  await pro.getByRole("button", { name: "Send to the team" }).click();
  await expect(pro.getByText("Sent to the MastiPop team.")).toBeVisible();
  // Signed in on this phone now: the same link goes straight to their profile.
  await pro.goto(link.pathname);
  await expect(pro).toHaveURL(/\/pro$/);
  await expect(pro.locator(".vsteps")).toContainText("Profile sent");

  // Founder: the answer is there, and they're back in review; approve.
  await page.reload();
  await expect(page.getByText("Yes, here is one from a sangeet last month.")).toBeVisible();
  await expect(status).toContainText("Waiting for review");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved. They've been told.")).toBeVisible();
  const [after] = await sql`select onboarding_state from vendors where id = ${v.id}`;
  expect(after.onboarding_state).toBe("APPROVED");
});

test("the test links page is never on a built site", async ({ page }) => {
  const res = await page.goto("/dev");
  expect(res?.status()).toBe(404);
});

test("the founder deletes a test sign-up; the confirm names them and they leave the board", async ({ page }) => {
  const tail = String(Date.now()).slice(-7);
  const name = `Remove Pro ${tail}`;
  const [v] = await sql`
    insert into vendors (contact_name, city, categories, phone, onboarding_state)
    values (${name}, 'Fremont', ${["decor"]}, ${`+1555${tail}`}, 'PROFILE_DRAFT')
    returning id`;
  await opsSignIn(page);
  await page.goto(`/ops/review/${v.id}`);
  await expect(page.getByRole("heading", { name: new RegExp(name) })).toBeVisible();
  await page.getByRole("button", { name: `Remove ${name}…` }).click();
  await expect(page.getByText(/has no jobs yet, so everything about them is deleted for good/)).toBeVisible();
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  await expect(page.getByText(`${name} is deleted.`)).toBeVisible();
  expect(await sql`select id from vendors where id = ${v.id}`).toHaveLength(0);
  const [log] = await sql`select actor from ops_audit where action = 'pro_deleted' and entity_id = ${v.id}`;
  expect(log.actor).toBe("ops-review@example.com");
  await expect(page.getByRole("link", { name: "Back to New pros" })).toBeVisible();
  // A fresh load of the board (earlier /ops pages stay mounted, hidden, after client navigation).
  await page.goto("/ops/review");
  await expect(page.getByRole("heading", { name: /New pros/ })).toBeVisible();
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
