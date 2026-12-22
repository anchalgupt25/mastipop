// Every e2e test imports `test` and `expect` from here instead of @playwright/test.
//
// All tests run from this one computer, so to the server they would share one network address and
// one hourly sign-in code budget (business-rules §7), and fail each other at random in a full run.
// Each test gets its own made-up address instead. `next start` on this computer reads x-forwarded-for
// as sent; on Vercel the platform overwrites that header with the real address, so a visitor can't
// pick their own and the limit stays fully in force for real users.
import { test as base } from "@playwright/test";
import { randomInt } from "node:crypto";

/** A random private address (10.x.x.x), for a test or a second browser that needs its own. */
export const ownAddress = () => ({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });

export const test = base.extend({
  // A fresh address per test, so tests running side by side, and repeat runs within the hour, never share one.
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    await provide({ ...extraHTTPHeaders, ...ownAddress() });
  },
});

export { expect } from "@playwright/test";
