// "MastiPop.com/Pro" typed or auto-capitalised in WhatsApp lands on the pro sign-up, not a 404 (Dec 15, 2026).
import { expect, test } from "@playwright/test";

test("a capitalised /Pro link opens the pro sign-up", async ({ page }) => {
  await page.goto("/Pro");
  await expect(page).toHaveURL(/\/pro$/);
  await expect(page.getByText("How MastiPop works for pros")).toBeVisible();
});

test("a link with a full stop after it still opens the page", async ({ request }) => {
  const r = await request.get("/pro.", { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers().location).toMatch(/\/pro$/);
});

test("/Pro/Signin and a query string survive the redirect", async ({ request }) => {
  const r = await request.get("/Pro/Signin?from=wa", { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers().location).toMatch(/\/pro\/signin\?from=wa$/);
});

test("any page works with capitals, and codes in links keep their case", async ({ request }) => {
  const privacy = await request.get("/Privacy");
  expect(privacy.status()).toBe(200);
  expect(privacy.url()).toMatch(/\/privacy$/);
  const r = await request.get("/Pro/R/AbC123", { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers().location).toMatch(/\/pro\/r\/AbC123$/);
});
