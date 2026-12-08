// Each audience has its own space (Dec 6 restructure, docs/flows/01-waitlist-site.md):
// parents on / and /waitlist, pros on /pro (old /pros links land there), /workshop left free.
// Runs on the 390 px phone from playwright.config.ts. Test builds have planning on, so the home button says "Plan my party".
import { expect, test } from "@playwright/test";

test("home: for parents, one main button, no pro form or pro section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tell Mia about the party.");
  await expect(page.getByRole("form")).toHaveCount(0);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Plan my party" }).first()).toHaveAttribute("href", "/plan");
  // Other audiences only in "Also on MastiPop" (after the parents' content) and the footer.
  await expect(main.locator('a[href="/pro"], a[href="/workshops"]')).toHaveCount(2);
  await expect(main.locator('#also a[href="/pro"], #also a[href="/workshops"]')).toHaveCount(2);
  await expect(main).not.toContainText(/vendor/i);
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Are you a party pro?" })).toHaveAttribute("href", "/pro");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Teach a class" })).toHaveAttribute("href", "/workshops");
  if (process.env.SHOT_DIR) await page.locator("#also").screenshot({ path: `${process.env.SHOT_DIR}/also-390.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("home button opens planning with Mia", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Plan my party" }).first().click();
  await expect(page).toHaveURL(/\/plan$/);
});

test("home button keeps QR tags", async ({ page }) => {
  await page.goto("/?src=talk-ghc");
  await page.getByRole("main").getByRole("link", { name: "Plan my party" }).first().click();
  await expect(page).toHaveURL(/\/plan\?src=talk-ghc$/);
});

test("/waitlist: the parents' form only, links back home, nothing for pros", async ({ page }) => {
  await page.goto("/waitlist");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Join the waitlist.");
  await expect(page.getByRole("form", { name: "Join the waitlist" })).toBeVisible();
  await expect(page.getByRole("form")).toHaveCount(1);
  await expect(page.locator('a[href^="/pro"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/party pro|Register my interest|vendor/i);
  await page.getByRole("contentinfo").getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

for (const old of ["/pros", "/pros?utm_source=wa"]) {
  test(`old outreach link ${old} opens the pro sign-up at /pro`, async ({ page }) => {
    await page.goto(old);
    await expect(page).toHaveURL(new RegExp(`/pro${old.includes("?") ? "\\?utm_source=wa" : ""}$`));
    await expect(page.getByRole("form", { name: "Join the waitlist" })).toHaveCount(0);
  });
}

test("/pro is the pro sign-up, with the pros' link preview", async ({ page, request }) => {
  const res = await request.get("/pro");
  expect(res.status()).toBe(200);
  await page.goto("/pro");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/pro\/opengraph-image/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /MastiPop Pros/);
  // Pros never get sent to the parents' pages from here.
  await expect(page.locator('a[href="/waitlist"], a[href="/plan"]')).toHaveCount(0);
});

test("/pros is a redirect, not a page of its own", async ({ request }) => {
  const res = await request.get("/pros", { maxRedirects: 0 });
  expect([307, 308]).toContain(res.status());
  expect(res.headers()["location"]).toBe("/pro");
});

for (const [old, to] of [
  ["/#host", /\/waitlist$/],
  ["/#join", /\/waitlist$/],
  ["/?src=talk-ghc#host", /\/waitlist\?src=talk-ghc$/],
  ["/#pro", /\/pro$/],
  ["/#vendor", /\/pro$/],
] as const) {
  test(`old ${old} link goes to the right audience`, async ({ page }) => {
    await page.goto(old);
    await expect(page).toHaveURL(to);
  });
}

test("/workshop (no s) goes to the workshops page", async ({ request }) => {
  const res = await request.get("/workshop", { maxRedirects: 0 });
  expect([307, 308]).toContain(res.status());
  expect(res.headers()["location"]).toBe("/workshops");
});

test("home → Also on MastiPop: workshops and pro sign-up open, without the home page's styles", async ({ page }) => {
  for (const [name, url] of [
    ["MastiPop Workshops", /\/workshops$/],
    ["Join as a MastiPop Pro", /\/pro$/],
  ] as const) {
    await page.goto("/");
    await page.locator("#also").getByRole("link", { name }).click();
    await expect(page).toHaveURL(url);
    expect(await hasRule(page, ".hero-title")).toBe(false);
  }
});

// Home page styles (waitlist.css: .mia, .stage...) must never stay loaded on the chat screens, and the chat
// styles never on the home page: links between them are full page loads (Dec 6 fix: squashed Mia bubbles on /pro).
const hasRule = (page: import("@playwright/test").Page, selector: string) =>
  page.evaluate((sel) => {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (Array.from(sheet.cssRules).some((r) => r instanceof CSSStyleRule && r.selectorText.split(",").map((x) => x.trim()).includes(sel))) return true;
      } catch {}
    }
    return false;
  }, selector);

test("home footer → /pro: the sign-up chat doesn't keep the home page's styles", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Are you a party pro?" }).click();
  await expect(page).toHaveURL(/\/pro$/);
  await expect(page.locator(".pro-welcome, .plan-page").first()).toBeVisible();
  expect(await hasRule(page, ".hero-title")).toBe(false);
  expect(await hasRule(page, ".stage")).toBe(false);
});

test("home button → /plan, and back home: neither page keeps the other's styles", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Plan my party" }).first().click();
  await expect(page).toHaveURL(/\/plan$/);
  expect(await hasRule(page, ".hero-title")).toBe(false);
  await page.getByRole("banner").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/$/);
  expect(await hasRule(page, ".plan-page")).toBe(false);
});

// Next keeps a page's CSS loaded on client-side navigation, so the home page's styles must stay inside
// .wl: unscoped .mia (40px avatar) and .done once squeezed Mia's messages to one word per line on /pro.
test("home → /pro by link: the home page's styles don't leak into the pro app", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Are you a party pro?" }).click();
  await expect(page).toHaveURL(/\/pro$/);
  const bubble = page.locator(".bubble.mia").first();
  await expect(bubble).toBeVisible();
  const look = await bubble.evaluate((el) => {
    const s = getComputedStyle(el);
    return { width: el.getBoundingClientRect().width, padding: s.padding, textAlign: s.textAlign };
  });
  expect(look.width).toBeGreaterThan(120);
  expect(look.textAlign).not.toBe("center");
  // A ribbon segment marked done stays a thin bar, not the home page's thank-you box.
  const done = await page.evaluate(() => {
    const li = document.createElement("li");
    li.className = "done";
    const ol = document.createElement("ol");
    ol.className = "vsteps-bar";
    ol.appendChild(li);
    document.querySelector(".vendor-app")!.appendChild(ol);
    const h = li.getBoundingClientRect().height;
    ol.remove();
    return h;
  });
  expect(done).toBeLessThan(10);
});
