// Hard rule 9: nothing real leaves a dev or test build.
import { describe, expect, it } from "vitest";
import { MemoryOutbox, resolveSendMode, createSenders } from "@/adapters";

describe("SEND_MODE", () => {
  it("defaults to log", () => {
    expect(resolveSendMode({})).toBe("log");
  });
  it("accepts log explicitly", () => {
    expect(resolveSendMode({ SEND_MODE: "log" })).toBe("log");
  });
  it("rejects unknown values", () => {
    expect(() => resolveSendMode({ SEND_MODE: "yes" })).toThrow(/SEND_MODE/);
  });
  it("refuses live inside tests, whatever the variable says", () => {
    expect(() => resolveSendMode({ SEND_MODE: "live", VITEST: "true" })).toThrow(/test/);
  });
  it("refuses live outside production", () => {
    expect(() => resolveSendMode({ SEND_MODE: "live", NODE_ENV: "development" })).toThrow(/production/);
  });
});

describe("fake senders", () => {
  it("record email, SMS and WhatsApp to the outbox instead of sending", async () => {
    const outbox = new MemoryOutbox();
    const send = createSenders({ mode: "log", outbox });
    await send.email({ to: "parent@example.com", template: "waitlist_host", subject: "You're on the MastiPop list", body: "Hi" });
    await send.sms({ to: "+15550100", template: "otp", body: "123456 is your MastiPop code." });
    await send.whatsapp({ to: "+15550101", template: "job_offer", body: "A new party job for you" });
    expect(outbox.items.map((m) => [m.channel, m.template, m.mode])).toEqual([
      ["email", "waitlist_host", "log"],
      ["sms", "otp", "log"],
      ["whatsapp", "job_offer", "log"],
    ]);
  });

  it("has no live senders yet, so live mode fails instead of guessing", () => {
    expect(() => createSenders({ mode: "live", outbox: new MemoryOutbox() })).toThrow(/not configured/);
  });

  it("refuses real-looking phone numbers in fixtures outside +1 555", async () => {
    const send = createSenders({ mode: "log", outbox: new MemoryOutbox(), testDataRules: true });
    await expect(send.sms({ to: "+14085551234", template: "otp", body: "x" })).rejects.toThrow(/555/);
  });
});
