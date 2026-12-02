// Flow 06 (hosts): email codes and waitlist invite links. Numbers come from config.auth.
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { config } from "@/config";
import { MemoryOutbox, createSenders } from "@/adapters";
import { FakeClock } from "@/time";
import { sendEmailCode, verifyEmailCode, createInviteLink, redeemInviteLink } from "@/auth/host";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

// Each run gets its own IP block: rate limits are stored per IP, and the fake clock sits at a fixed time.
const NET = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const unique = () => `h${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
const lastCode = (outbox: MemoryOutbox) => outbox.items.at(-1)!.body.match(/\b(\d{6})\b/)![1];

function setup(start = "2026-11-12T18:00:00Z") {
  const outbox = new MemoryOutbox();
  const clock = new FakeClock(new Date(start));
  return { outbox, clock, deps: { db, clock, send: createSenders({ mode: "log", outbox }), config } };
}

describe("email codes", () => {
  it("sends a 6-digit code that verifies once", async () => {
    const { outbox, deps } = setup();
    const email = unique();
    expect(await sendEmailCode(deps, { email, ip: `${NET}.1` })).toEqual({ status: "sent" });
    expect(outbox.items[0]).toMatchObject({ channel: "email", template: "signin_code", to: email });
    const code = lastCode(outbox);
    expect(outbox.items[0].subject).toBe(`Your MastiPop code: ${code}`);
    const ok = await verifyEmailCode(deps, { email, code });
    expect(ok).toMatchObject({ status: "verified", hostId: expect.any(String) });
    expect(await verifyEmailCode(deps, { email, code })).toMatchObject({ status: "invalid" });
  });

  it(`expires after ${config.auth.otp_ttl_minutes} minutes`, async () => {
    const { outbox, clock, deps } = setup();
    const email = unique();
    await sendEmailCode(deps, { email, ip: `${NET}.2` });
    clock.advanceMinutes(config.auth.otp_ttl_minutes + 1);
    expect(await verifyEmailCode(deps, { email, code: lastCode(outbox) })).toMatchObject({ status: "expired" });
  });

  it("a resend invalidates the old code", async () => {
    const { outbox, deps } = setup();
    const email = unique();
    await sendEmailCode(deps, { email, ip: `${NET}.3` });
    const first = lastCode(outbox);
    await sendEmailCode(deps, { email, ip: `${NET}.3` });
    const second = lastCode(outbox);
    if (first !== second) expect(await verifyEmailCode(deps, { email, code: first })).toMatchObject({ status: "invalid" });
    expect(await verifyEmailCode(deps, { email, code: second })).toMatchObject({ status: "verified" });
  });

  it(`locks for ${config.auth.otp_lockout_minutes} minutes after ${config.auth.otp_max_attempts} wrong tries, and says so`, async () => {
    const { outbox, clock, deps } = setup();
    const email = unique();
    await sendEmailCode(deps, { email, ip: `${NET}.4` });
    const code = lastCode(outbox);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < config.auth.otp_max_attempts - 1; i++) {
      expect(await verifyEmailCode(deps, { email, code: wrong })).toMatchObject({ status: "invalid" });
    }
    expect(await verifyEmailCode(deps, { email, code: wrong })).toMatchObject({ status: "locked", minutes: config.auth.otp_lockout_minutes });
    expect(await verifyEmailCode(deps, { email, code })).toMatchObject({ status: "locked" });
    clock.advanceMinutes(config.auth.otp_lockout_minutes + 1);
    await sendEmailCode(deps, { email, ip: `${NET}.4` });
    expect(await verifyEmailCode(deps, { email, code: lastCode(outbox) })).toMatchObject({ status: "verified" });
  });

  it(`at most ${config.auth.otp_max_sends_per_hour} sends per email and per IP per hour`, async () => {
    const { deps } = setup();
    const email = unique();
    for (let i = 0; i < config.auth.otp_max_sends_per_hour; i++) {
      expect((await sendEmailCode(deps, { email, ip: `${NET}.${100 + i}` })).status).toBe("sent");
    }
    expect((await sendEmailCode(deps, { email, ip: `${NET}.99` })).status).toBe("rate_limited");

    const ip = `${NET}.200`;
    for (let i = 0; i < config.auth.otp_max_sends_per_hour; i++) await sendEmailCode(deps, { email: unique(), ip });
    expect((await sendEmailCode(deps, { email: unique(), ip })).status).toBe("rate_limited");
  });

  it("doesn't reveal whether an email already has an account", async () => {
    const { outbox, deps } = setup();
    const email = unique();
    await sendEmailCode(deps, { email, ip: `${NET}.4` });
    await verifyEmailCode(deps, { email, code: lastCode(outbox) });
    const again = await sendEmailCode(deps, { email, ip: `${NET}.5` });
    const fresh = await sendEmailCode(deps, { email: unique(), ip: `${NET}.6` });
    expect(again).toEqual(fresh);
  });

  it("stores only a hash of the code", async () => {
    const { outbox, deps } = setup();
    const email = unique();
    await sendEmailCode(deps, { email, ip: `${NET}.5` });
    const code = lastCode(outbox);
    const rows = await db.execute(sql`select * from email_codes where email = ${email}`);
    expect(JSON.stringify(rows)).not.toContain(code);
  });
});

describe("waitlist invite links", () => {
  it(`work once, within ${config.auth.host_invite_link_ttl_days} days, and sign the parent in`, async () => {
    const { clock, deps } = setup();
    const email = unique();
    const { token } = await createInviteLink(deps, { email, name: "Priya", city: "Fremont", partyMonth: "2027-02" });
    const first = await redeemInviteLink(deps, { token });
    expect(first).toMatchObject({ status: "ok", hostId: expect.any(String), prefill: { name: "Priya", email, city: "Fremont", partyMonth: "2027-02" } });
    expect(await redeemInviteLink(deps, { token })).toMatchObject({ status: "used", email });

    const late = await createInviteLink(deps, { email: unique(), name: "Asha" });
    clock.advanceHours(24 * config.auth.host_invite_link_ttl_days + 1);
    expect(await redeemInviteLink(deps, { token: late.token })).toMatchObject({ status: "expired" });
  });

  it("an unknown token is just invalid", async () => {
    const { deps } = setup();
    expect(await redeemInviteLink(deps, { token: "nope" })).toEqual({ status: "invalid" });
  });
});
