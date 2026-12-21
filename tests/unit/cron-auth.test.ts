import { describe, expect, it } from "vitest";
import { cronAuthorized } from "@/server/jobs";

const secret = "s".repeat(40);
describe("the timer endpoint only runs for pg_cron's secret", () => {
  it.each([
    ["the right secret", `Bearer ${secret}`, secret, true],
    ["no header", null, secret, false],
    ["a wrong secret", `Bearer ${"x".repeat(40)}`, secret, false],
    ["the secret without Bearer", secret, secret, false],
    ["a prefix of the secret", `Bearer ${secret.slice(0, 10)}`, secret, false],
    ["no secret configured", "Bearer ", undefined, false],
    ["an empty secret configured", "Bearer ", "", false],
    ["a short secret configured", "Bearer short", "short", false],
  ])("%s", (_name, header, configured, ok) => {
    expect(cronAuthorized(header, configured)).toBe(ok);
  });
});

describe("every timer kind has a handler", () => {
  it("runs the pro sign-up reminder, the 48-hour hold, the package review reminder, the Google Calendar read and the quote timers", async () => {
    const { dueJobHandlers } = await import("@/server/jobs");
    const { REMINDER_JOB } = await import("@/vendor/reminder");
    const { HOLD_EXPIRY_JOB } = await import("@/server/booking");
    const { REVIEW_REMINDER_JOB } = await import("@/server/package-review");
    const { CALENDAR_SYNC_JOB } = await import("@/vendor/google-calendar");
    const { QUOTE_EXPIRE_JOB, QUOTE_RELEASE_JOB, QUOTE_REMINDER_JOB } = await import("@/server/quotes");
    const { ASKS_AUTO_SEND_JOB, ASKS_REMINDER_JOB } = await import("@/server/quote-approval");
    const handlers = dueJobHandlers({} as Parameters<typeof dueJobHandlers>[0]);
    expect(Object.keys(handlers).sort()).toEqual([CALENDAR_SYNC_JOB, HOLD_EXPIRY_JOB, REMINDER_JOB, REVIEW_REMINDER_JOB, QUOTE_REMINDER_JOB, QUOTE_EXPIRE_JOB, QUOTE_RELEASE_JOB, ASKS_REMINDER_JOB, ASKS_AUTO_SEND_JOB].sort());
  });
});
