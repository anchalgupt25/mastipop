// Hard rule 9: nothing real leaves a dev or test build.
import { describe, expect, it } from "vitest";
import { MemoryOutbox, resolveSendMode, createSenders, resendTransport } from "@/adapters";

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

  it("live mode needs a live email transport", () => {
    expect(() => createSenders({ mode: "live", outbox: new MemoryOutbox() })).toThrow(/not configured/);
  });

  it("live email goes through the transport and is logged as live", async () => {
    const outbox = new MemoryOutbox();
    const sent: unknown[] = [];
    const send = createSenders({ mode: "live", outbox, liveEmail: async (m) => void sent.push(m) });
    await send.email({ to: "parent@example.com", template: "waitlist_host", subject: "Hi", body: "Hi" });
    expect(sent).toHaveLength(1);
    expect(outbox.items[0]).toMatchObject({ channel: "email", mode: "live" });
  });

  it("plain SMS is held, not sent, in live mode (no texting registration yet); WhatsApp is off until slice 4", async () => {
    const outbox = new MemoryOutbox();
    const send = createSenders({ mode: "live", outbox, liveEmail: async () => {} });
    await send.sms({ to: "+15550100", template: "vendor_onboarding_reminder", body: "x" });
    expect(outbox.items[0]).toMatchObject({ channel: "sms", mode: "log", template: "vendor_onboarding_reminder" });
    await expect(send.whatsapp({ to: "+15550100", template: "job_offer", body: "x" })).rejects.toThrow(/slice 4/);
  });

  it("the Resend transport posts the email with the API key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "x" }), { status: 200 });
    }) as unknown as typeof fetch;
    const transport = resendTransport({ apiKey: "test-key", from: "MastiPop <hello@mastipop.com>", replyTo: "mastipopadmin@gmail.com", fetch: fakeFetch });
    await transport({ to: "parent@example.com", template: "waitlist_host", subject: "Hi", body: "Hello" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ from: "MastiPop <hello@mastipop.com>", reply_to: "mastipopadmin@gmail.com", to: ["parent@example.com"], subject: "Hi", text: "Hello" });
  });

  it("sends the HTML version too when there is one", async () => {
    let body: Record<string, unknown> = {};
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await resendTransport({ apiKey: "k", from: "a@example.com", fetch: fakeFetch })({ to: "p@example.com", template: "t", subject: "s", body: "plain", html: "<b>rich</b>" });
    expect(body).toMatchObject({ text: "plain", html: "<b>rich</b>" });
  });

  it("a failed Resend call throws so the caller knows", async () => {
    const fakeFetch = (async () => new Response("nope", { status: 422 })) as unknown as typeof fetch;
    const transport = resendTransport({ apiKey: "k", from: "a@example.com", fetch: fakeFetch });
    await expect(transport({ to: "p@example.com", template: "t", subject: "s", body: "b" })).rejects.toThrow(/422/);
  });

  it("refuses real-looking phone numbers in fixtures outside +1 555", async () => {
    const send = createSenders({ mode: "log", outbox: new MemoryOutbox(), testDataRules: true });
    await expect(send.sms({ to: "+14085551234", template: "otp", body: "x" })).rejects.toThrow(/555/);
  });
});
