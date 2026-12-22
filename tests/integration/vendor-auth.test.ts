// Flow 06 (vendors) acceptance criteria: codes, lockout, expiry, resend, rate limits, no enumeration,
// 60-day device sessions and a fresh code after 30+ days without use. Numbers come from config.auth.
import { afterAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { EmailProviderError, MemoryOutbox, createSenders } from "@/adapters";
import { config } from "@/config";
import { opsFlags, vendorCodes } from "@/db/schema";
import { FakeClock } from "@/time";
import { createVendorSession, maskPhone, normaliseDestination, sendVendorCode, vendorFromSession, verifyVendorCode } from "@/auth/vendor";
import { twilioVerifier } from "@/auth/verify";
import { createVendor, markVerified } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const NET = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
let n = 0;
const phone = () => `+1555${String(Date.now()).slice(-5)}${String(n++ % 100).padStart(2, "0")}`;
const lastCode = (outbox: MemoryOutbox) => outbox.items.at(-1)!.body.match(/\b(\d{6})\b/)![1];

function setup(start = "2026-11-18T18:00:00Z") {
  const outbox = new MemoryOutbox();
  const clock = new FakeClock(new Date(start));
  return { outbox, clock, deps: { db, clock, send: createSenders({ mode: "log", outbox }), config } };
}

describe("phone codes", () => {
  it("texts a 6-digit code that works once; the code is never stored in the clear", async () => {
    const { outbox, deps } = setup();
    const to = phone();
    const sent = await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.1`, purpose: "signin" });
    expect(sent).toMatchObject({ status: "sent", destination: to });
    expect(outbox.items.at(-1)).toMatchObject({ channel: "sms", to, mode: "log" });
    const code = lastCode(outbox);
    const [row] = await db.select().from(vendorCodes).where(eq(vendorCodes.destination, to));
    expect(row.codeHash).not.toContain(code);
    expect(await verifyVendorCode(deps, { channel: "sms", to, code })).toMatchObject({ status: "verified", vendorId: null });
    expect(await verifyVendorCode(deps, { channel: "sms", to, code })).toMatchObject({ status: "invalid" });
  });

  it(`a wrong code is an inline error; the ${config.auth.otp_max_attempts}th wrong try locks for ${config.auth.otp_lockout_minutes} minutes`, async () => {
    const { outbox, deps, clock } = setup();
    const to = phone();
    await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.2`, purpose: "signin" });
    const good = lastCode(outbox);
    const bad = good === "000000" ? "111111" : "000000";
    for (let i = 1; i < config.auth.otp_max_attempts; i++) expect(await verifyVendorCode(deps, { channel: "sms", to, code: bad })).toEqual({ status: "invalid" });
    expect(await verifyVendorCode(deps, { channel: "sms", to, code: bad })).toEqual({ status: "locked", minutes: config.auth.otp_lockout_minutes });
    expect(await verifyVendorCode(deps, { channel: "sms", to, code: good })).toMatchObject({ status: "locked" });
    expect(await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.2`, purpose: "signin" })).toMatchObject({ status: "locked" });
    clock.advanceMinutes(config.auth.otp_lockout_minutes + 1);
    expect(await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.2`, purpose: "signin" })).toMatchObject({ status: "sent" });
  });

  it(`codes expire after ${config.auth.otp_ttl_minutes} minutes`, async () => {
    const { outbox, deps, clock } = setup();
    const to = phone();
    await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.3`, purpose: "signin" });
    const code = lastCode(outbox);
    clock.advanceMinutes(config.auth.otp_ttl_minutes + 1);
    expect(await verifyVendorCode(deps, { channel: "sms", to, code })).toEqual({ status: "expired" });
  });

  it("after Resend the earlier code still works (emails arrive late), and using one ends the others", async () => {
    const { outbox, deps, clock } = setup();
    const to = `late-${n++}-${Date.now()}@example.com`;
    await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.4`, purpose: "signin" });
    const first = lastCode(outbox);
    clock.advanceMinutes(2);
    await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.4`, purpose: "signin" });
    const second = lastCode(outbox);
    expect(await verifyVendorCode(deps, { channel: "email", to, code: first })).toMatchObject({ status: "verified" });
    if (second !== first) expect(await verifyVendorCode(deps, { channel: "email", to, code: second })).toEqual({ status: "invalid" });
  });

  it(`wrong tries count across every live code, so Resend never gives more guesses (${config.auth.otp_max_attempts} in all)`, async () => {
    const { outbox, deps } = setup();
    const to = `tries-${n++}-${Date.now()}@example.com`;
    const codes: string[] = [];
    for (let i = 0; i < 3; i++) {
      await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.5`, purpose: "signin" });
      codes.push(lastCode(outbox));
    }
    const bad = ["000000", "111111", "222222", "333333"].find((c) => !codes.includes(c))!;
    for (let i = 1; i < config.auth.otp_max_attempts; i++) expect(await verifyVendorCode(deps, { channel: "email", to, code: bad })).toEqual({ status: "invalid" });
    expect(await verifyVendorCode(deps, { channel: "email", to, code: bad })).toEqual({ status: "locked", minutes: config.auth.otp_lockout_minutes });
    for (const c of codes) expect(await verifyVendorCode(deps, { channel: "email", to, code: c })).toMatchObject({ status: "locked" });
  });

  it(`at most ${config.auth.otp_max_sends_per_hour} sends per number per hour, and says how long to wait`, async () => {
    const { deps, clock } = setup();
    const to = phone();
    for (let i = 0; i < config.auth.otp_max_sends_per_hour; i++) {
      expect((await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.${10 + i}`, purpose: "signin" })).status).toBe("sent");
      clock.advanceMinutes(5);
    }
    // The first send was 25 minutes ago, so it drops out of the hour in 35 minutes.
    expect(await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.40`, purpose: "signin" })).toEqual({ status: "rate_limited", minutes: 35 });
    clock.advanceMinutes(35);
    expect((await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.42`, purpose: "signin" })).status).toBe("sent");
  });

  it(`per network address the limit is much looser (${config.auth.otp_max_sends_per_hour_per_ip} an hour), so pros on one mobile network don't block each other`, async () => {
    expect(config.auth.otp_max_sends_per_hour_per_ip).toBeGreaterThanOrEqual(config.auth.otp_max_sends_per_hour * 4);
    const { deps } = setup();
    const ip = `${NET}.41`;
    for (let i = 0; i < config.auth.otp_max_sends_per_hour_per_ip; i++) {
      expect((await sendVendorCode(deps, { channel: "sms", to: phone(), ip, purpose: "signin" })).status).toBe("sent");
    }
    expect(await sendVendorCode(deps, { channel: "sms", to: phone(), ip, purpose: "signin" })).toEqual({ status: "rate_limited", minutes: 60 });
  });

  it("no account enumeration: an unknown and a known number get the same answer", async () => {
    const { deps } = setup();
    const known = phone();
    const id = await createVendor({ db, clock: deps.clock, config });
    await markVerified({ db, clock: deps.clock, config }, id, "sms", known);
    const a = await sendVendorCode(deps, { channel: "sms", to: known, ip: `${NET}.50`, purpose: "signin" });
    const b = await sendVendorCode(deps, { channel: "sms", to: phone(), ip: `${NET}.51`, purpose: "signin" });
    const strip = (r: typeof a) => ({ ...r, destination: undefined, logCode: undefined });
    expect(strip(a)).toEqual(strip(b));
  });

  it("verifying a known number returns that vendor", async () => {
    const { outbox, deps } = setup();
    const to = phone();
    const id = await createVendor({ db, clock: deps.clock, config });
    await markVerified({ db, clock: deps.clock, config }, id, "sms", to);
    await sendVendorCode(deps, { channel: "sms", to, ip: `${NET}.52`, purpose: "signin" });
    expect(await verifyVendorCode(deps, { channel: "sms", to, code: lastCode(outbox) })).toMatchObject({ status: "verified", vendorId: id });
  });

  it("email is the backup channel, with the same rules", async () => {
    const { outbox, deps } = setup();
    const to = `V${Date.now()}@Example.com`;
    await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.53`, purpose: "verify" });
    expect(outbox.items.at(-1)).toMatchObject({ channel: "email", to: to.toLowerCase(), template: "signin_code" });
    const code = outbox.items.at(-1)!.subject!.match(/\d{6}/)![0];
    expect(await verifyVendorCode(deps, { channel: "email", to, code })).toMatchObject({ status: "verified" });
  });
});

describe("live SMS goes through Twilio Verify, which holds the code", () => {
  it("stores no code hash and asks Twilio to check", async () => {
    const { deps } = setup();
    const calls: string[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push(`${url} ${String(init.body)}`);
      return new Response(JSON.stringify({ status: String(init.body).includes("Code=123456") ? "approved" : "pending" }), { status: 200 });
    }) as unknown as typeof fetch;
    const sms = twilioVerifier({ accountSid: "AC_test", keySid: "SK_test", keySecret: "secret", serviceSid: "VA_test", fetch: fakeFetch });
    const to = phone();
    expect(await sendVendorCode({ ...deps, sms }, { channel: "sms", to, ip: `${NET}.60`, purpose: "signin" })).toEqual({ status: "sent", destination: to });
    const [row] = await db.select().from(vendorCodes).where(eq(vendorCodes.destination, to));
    expect(row.codeHash).toBeNull();
    expect(await verifyVendorCode({ ...deps, sms }, { channel: "sms", to, code: "654321" })).toEqual({ status: "invalid" });
    expect(await verifyVendorCode({ ...deps, sms }, { channel: "sms", to, code: "123456" })).toMatchObject({ status: "verified" });
    expect(calls[0]).toMatch(/verify\.twilio\.com\/v2\/Services\/VA_test\/Verifications/);
  });
  it("when Twilio refuses a text, the pro gets a calm answer and the founder sees Twilio's reason (never the number)", async () => {
    const { deps } = setup();
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ code: 21608, message: "The number +15551234567 is unverified. Trial accounts cannot send messages to unverified numbers", status: 400 }), { status: 400 })) as unknown as typeof fetch;
    const sms = twilioVerifier({ accountSid: "AC_test", keySid: "SK_test", keySecret: "secret", serviceSid: "VA_test", fetch: fakeFetch });
    const to = phone();
    const vendorId = await createVendor({ db, clock: deps.clock, config });
    expect(await sendVendorCode({ ...deps, sms }, { channel: "sms", to, ip: `${NET}.61`, purpose: "verify", vendorId })).toEqual({ status: "send_failed", channel: "sms", providerCode: 21608 });
    const [flag] = await db.select().from(opsFlags).where(and(eq(opsFlags.kind, "sms_send_failed"), eq(opsFlags.entityId, vendorId))).orderBy(desc(opsFlags.createdAt));
    expect(flag.note).toContain("21608");
    expect(flag.note).toMatch(/trial/i);
    expect(flag.note).not.toContain(to.slice(2));
    expect(flag.note).not.toContain("5551234567");
  });

  it("a Twilio outage is a failed send, not a crash", async () => {
    const { deps } = setup();
    const fakeFetch = (async () => new Response("bad gateway", { status: 502 })) as unknown as typeof fetch;
    const sms = twilioVerifier({ accountSid: "AC_test", keySid: "SK_test", keySecret: "secret", serviceSid: "VA_test", fetch: fakeFetch });
    expect(await sendVendorCode({ ...deps, sms }, { channel: "sms", to: phone(), ip: `${NET}.62`, purpose: "signin" })).toEqual({ status: "send_failed", channel: "sms", providerCode: null });
  });
});

describe("when the email doesn't go out", () => {
  const failingEmail = (status: number | null) => {
    const { deps, ...rest } = setup();
    const email = async () => {
      throw status ? new EmailProviderError(status) : new TypeError("fetch failed");
    };
    return { ...rest, deps, failing: { ...deps, send: { ...deps.send, email } } };
  };
  const email = () => `pro-${String(Date.now()).slice(-6)}-${n++}@example.com`;

  it("the pro gets a calm answer and the founder an email_send_failed flag with Resend's status, never the address or code", async () => {
    const { failing } = failingEmail(503);
    const to = email();
    const vendorId = await createVendor({ db, clock: failing.clock, config });
    expect(await sendVendorCode(failing, { channel: "email", to, ip: `${NET}.70`, purpose: "verify", vendorId })).toEqual({ status: "send_failed", channel: "email", providerCode: 503 });
    const [flag] = await db.select().from(opsFlags).where(and(eq(opsFlags.kind, "email_send_failed"), eq(opsFlags.entityId, vendorId)));
    expect(flag.note).toBe("Resend 503");
    const [row] = await db.select().from(vendorCodes).where(eq(vendorCodes.destination, to));
    expect(row.invalidatedAt).not.toBeNull();
  });

  it("a Resend outage is a failed send, not a crash", async () => {
    const { failing } = failingEmail(null);
    expect(await sendVendorCode(failing, { channel: "email", to: email(), ip: `${NET}.71`, purpose: "signin" })).toEqual({ status: "send_failed", channel: "email", providerCode: null });
  });

  it("failed sends don't count toward the hourly limit, and the earlier code still works", async () => {
    const { deps, failing, outbox } = failingEmail(500);
    const to = email();
    expect((await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.72`, purpose: "signin" })).status).toBe("sent");
    const first = lastCode(outbox);
    for (let i = 0; i < config.auth.otp_max_sends_per_hour + 2; i++) {
      expect((await sendVendorCode(failing, { channel: "email", to, ip: `${NET}.73`, purpose: "signin" })).status).toBe("send_failed");
    }
    expect(await verifyVendorCode(deps, { channel: "email", to, code: first })).toMatchObject({ status: "verified" });
    for (let i = 1; i < config.auth.otp_max_sends_per_hour; i++) {
      expect((await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.74`, purpose: "signin" })).status).toBe("sent");
    }
    expect((await sendVendorCode(deps, { channel: "email", to, ip: `${NET}.74`, purpose: "signin" })).status).toBe("rate_limited");
  });
});

describe("device sessions", () => {
  it(`last ${config.auth.vendor_session_days} days on the device`, async () => {
    const { deps, clock } = setup();
    const id = await createVendor({ db, clock, config });
    const { token } = await createVendorSession(deps, id);
    for (let d = 0; d < config.auth.vendor_session_days - 1; d += 20) {
      clock.advanceMinutes(20 * 24 * 60);
      if (d + 20 < config.auth.vendor_session_days) expect(await vendorFromSession(deps, token)).toBe(id);
    }
    clock.advanceMinutes(30 * 24 * 60);
    expect(await vendorFromSession(deps, token)).toBeNull();
  });

  it(`need a fresh code after ${config.auth.reverify_after_inactive_days}+ days without use`, async () => {
    const { deps, clock } = setup();
    const id = await createVendor({ db, clock, config });
    const { token } = await createVendorSession(deps, id);
    clock.advanceMinutes((config.auth.reverify_after_inactive_days + 1) * 24 * 60);
    expect(await vendorFromSession(deps, token)).toBeNull();
  });

  it("a made-up token signs nobody in", async () => {
    const { deps } = setup();
    expect(await vendorFromSession(deps, "not-a-token")).toBeNull();
  });
});

describe("helpers", () => {
  it.each([
    ["(408) 555-0142", "+14085550142"],
    ["408.555.0142", "+14085550142"],
    ["1 408 555 0142", "+14085550142"],
    ["+91 98765 43210", "+919876543210"],
    ["555-0142", null],
  ])("phone %s → %s", (raw, out) => expect(normaliseDestination("sms", raw)).toBe(out));
  it("masks the number on the code screen", () => expect(maskPhone("+14085550142")).toBe("(408) ••• 0142"));
});
