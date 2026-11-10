import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the placeholder home page loads on a phone", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/MastiPop/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kids' parties, planned for you.");
  await expect(page.getByText("No MastiPop fees for you.")).toBeVisible();
});

test("has no serious accessibility problems", async ({ page }) => {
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
