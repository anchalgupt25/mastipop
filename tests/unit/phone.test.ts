// A co-decider's WhatsApp number is stored in international form, with its country code.
import { describe, expect, it } from "vitest";
import { intlNumber } from "@/intake/phone";

describe("intlNumber", () => {
  it.each([
    ["+1", "650 555 0100", "+16505550100"],
    ["+1", "(650) 555-0100", "+16505550100"],
    ["+1", "1 650 555 0100", "+16505550100"],
    ["+91", "98765 43210", "+919876543210"],
    ["+91", "+91 98765 43210", "+919876543210"],
    ["other", "+44 7700 900123", "+447700900123"],
  ])("%s %s → %s", (country, raw, want) => {
    expect(intlNumber(country, raw)).toBe(want);
  });
  it.each([
    ["+1", "555 0100"],
    ["+91", "98765"],
    ["other", "7700 900123"],
    ["+1", ""],
  ])("rejects %s %j", (country, raw) => {
    expect(intlNumber(country, raw)).toBeNull();
  });
});
