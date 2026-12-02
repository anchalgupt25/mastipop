// "Start over" (test builds only): the old draft gives up its phone and email, so the same number
// can sign up again from scratch, and the send limits for that number and device reset.
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { config } from "@/config";
import { authDevices, vendorCodes, vendors } from "@/db/schema";
import { FakeClock } from "@/time";
import { createVendorSession, sendVendorCode, vendorFromSession, verifyVendorCode } from "@/auth/vendor";
import { createVendor, markVerified } from "@/vendor/onboarding";
import { releaseTestVendor, testToolsOn } from "@/vendor/test-reset";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const IP = `10.200.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const phone = `+1555${String(Date.now()).slice(-7)}`;

describe("start over in test builds", () => {
  it("is on only in a local dev build that can't send for real", () => {
    expect(testToolsOn({ NODE_ENV: "development" })).toBe(true);
    expect(testToolsOn({ NODE_ENV: "development", SEND_MODE: "live" })).toBe(false);
    expect(testToolsOn({ NODE_ENV: "production" })).toBe(false);
    expect(testToolsOn({ NODE_ENV: "test" })).toBe(false);
  });

  it("frees the phone, resets send limits and ends the old session; the old draft is kept", async () => {
    const clock = new FakeClock(new Date("2026-11-19T18:00:00Z"));
    const deps = { db, clock, send: createSenders({ mode: "log", outbox: new MemoryOutbox() }), config };
    const od = { db, clock, config };
    const first = await createVendor(od);
    await markVerified(od, first, "sms", phone);
    const { token } = await createVendorSession(deps, first);
    for (let i = 0; i < config.auth.otp_max_sends_per_hour; i++) await sendVendorCode(deps, { channel: "sms", to: phone, ip: IP, purpose: "signin" });
    expect((await sendVendorCode(deps, { channel: "sms", to: phone, ip: IP, purpose: "signin" })).status).toBe("rate_limited");

    await releaseTestVendor(db, first, IP);

    const [old] = await db.select().from(vendors).where(eq(vendors.id, first));
    expect(old.phone).toBeNull();
    expect(old.notes).toContain("Start over");
    expect(await vendorFromSession(deps, token)).toBeNull();
    expect(await db.select().from(vendorCodes).where(eq(vendorCodes.ip, IP))).toHaveLength(0);
    expect((await db.select().from(authDevices).where(eq(authDevices.userId, first)))[0].revokedAt).not.toBeNull();

    // The same number now signs up as someone new.
    const sent = await sendVendorCode(deps, { channel: "sms", to: phone, ip: IP, purpose: "signin" });
    expect(sent.status).toBe("sent");
    const checked = await verifyVendorCode(deps, { channel: "sms", to: phone, code: (sent as { logCode: string }).logCode });
    expect(checked).toMatchObject({ status: "verified", vendorId: null });
  });
});
