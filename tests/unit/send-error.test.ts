// Flow 06: what a pro reads when a code can't go out. Table-driven from business-rules §7.
import { describe, expect, it } from "vitest";
import { sendErrorText } from "@/auth/send-error";
import { CONTACT_EMAIL } from "@/site";

describe("sendErrorText", () => {
  it.each([
    [
      { status: "rate_limited", minutes: 40 } as const,
      "signin",
      /Please try again in 40 minutes\./,
    ],
    [
      { status: "rate_limited", minutes: 1 } as const,
      "signin",
      /Please try again in 1 minute\./,
    ],
    [
      { status: "send_failed", channel: "email", providerCode: 503 } as const,
      "signin",
      /^I couldn't send the email just now\. Please try again in a minute\.$/,
    ],
    [
      { status: "send_failed", channel: "email", providerCode: null } as const,
      "signup",
      /^I couldn't send the email just now\. Please try again in a minute\.$/,
    ],
    [
      { status: "send_failed", channel: "sms", providerCode: 21608 } as const,
      "signin",
      /couldn't send a text/,
    ],
    [{ status: "locked", minutes: 15 } as const, "signin", /wait 15 minutes/],
    [
      { status: "invalid_destination" } as const,
      "signin",
      /mobile number or an email/,
    ],
  ])("%o at %s", (r, where, want) => {
    expect(sendErrorText(r, where as "signin" | "signup")).toMatch(want);
  });

  it("a rate limit says how to reach the team", () => {
    expect(
      sendErrorText({ status: "rate_limited", minutes: 40 }, "signin"),
    ).toContain(CONTACT_EMAIL);
  });
});
