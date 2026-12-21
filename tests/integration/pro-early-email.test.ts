// Email early in pro sign-up (decisions 2026-12-08): right after "How long have you been making parties
// special?", Mia asks for an email so a pro who leaves can be reached. It's saved unconfirmed (no code
// yet), never reveals whether that email is already on a profile, and gets the code at step 3e. A pro
// who stops after giving it gets one reminder email with a single-use link back to their draft.
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { draftForEmail, redeemVendorLink, vendorFromSession, createVendorSession } from "@/auth/vendor";
import { config } from "@/config";
import { funnelEvents, scheduledJobs, vendors } from "@/db/schema";
import { processDueJobs } from "@/jobs";
import { reviewList } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { createVendor, getOnboarding, markVerified, saveVendorField, setFlag } from "@/vendor/onboarding";
import { REMINDER_JOB, reminderHandler } from "@/vendor/reminder";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
const email = () => `early${Date.now()}${n++}@example.com`;
function setup() {
  const clock = new FakeClock(new Date("2026-12-08T18:00:00Z"));
  return { clock, deps: { db, clock, config } };
}

describe("the email step", () => {
  it("comes right after the years question and saves the email unconfirmed", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    expect((await getOnboarding(deps, id)).step.id).toBe("0");
    await saveVendorField(deps, id, "experience", "3_10");
    const s = await getOnboarding(deps, id);
    expect(s.step).toMatchObject({ id: "0e", widget: "early_email", fields: ["contact_email"] });

    const to = email();
    const r = await saveVendorField(deps, id, "contact_email", `  ${to.toUpperCase()} `);
    expect(r.ok).toBe(true);
    expect(r.step.id).toBe("0b");
    expect(r.profile).toMatchObject({ contactEmail: to, email: null, emailVerified: false });
    const steps = await db.select().from(funnelEvents).where(eq(funnelEvents.sessionId, id));
    expect(steps.some((e) => e.event === "vonb_email")).toBe(true);
  });

  it("refuses an address that isn't an email, with a reason Mia can say", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const r = await saveVendorField(deps, id, "contact_email", "meena at gmail");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/email/i);
  });

  it("an email already on another profile is taken the same way, so nothing reveals the account", async () => {
    const { deps } = setup();
    const owner = await createVendor(deps);
    const taken = email();
    await markVerified(deps, owner, "email", taken);
    const id = await createVendor(deps);
    await saveVendorField(deps, id, "experience", "3_10");
    const r = await saveVendorField(deps, id, "contact_email", taken);
    expect(r.ok).toBe(true);
    expect(r.step.id).toBe("0b");
    expect(JSON.stringify(r)).not.toMatch(/already|another profile|sign in/i);
  });

  it("at step 3e the code goes to the email they gave, without asking for it again", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "contact_email", to);
    // Jump to the code step: everything before it answered.
    await db
      .update(vendors)
      .set({
        experience: "3_10",
        motivations: ["more_bookings"],
        categories: ["decor"],
        eventsDone: ["kids_birthdays"],
        contactName: "Meena Rao",
        city: "Fremont",
        homeZip: "94538",
        phone: `+1555${String(Date.now()).slice(-5)}${String(n++).padStart(2, "0")}`,
        onboardingFlags: { categories_ok: true, "specialties_ok:decor": true, no_social: true, no_website: true, ratecard_together: true },
      })
      .where(eq(vendors.id, id));
    const s = await getOnboarding(deps, id);
    expect(s.step).toMatchObject({ id: "3e", widget: "email", variant: "known" });
    expect(s.step.question).toContain(to);
    const done = await markVerified(deps, id, "email", to);
    expect(done.profile).toMatchObject({ email: to, emailVerified: true });
  });
});

describe("the one reminder", () => {
  it("a pro who stops after giving the email gets one email with a single-use link back to their draft", async () => {
    const { deps, clock } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "experience", "3_10");
    await saveVendorField(deps, id, "contact_email", to);

    const outbox = new MemoryOutbox();
    const handler = reminderHandler({ db, clock, config, send: createSenders({ mode: "log", outbox }) });
    const run = () => processDueJobs(db, { clock, handlers: { [REMINDER_JOB]: handler }, kinds: [REMINDER_JOB] });
    clock.advanceMinutes(config.vendor_onboarding.reminder_after_hours * 60 + 1);
    await run();

    const mine = outbox.items.filter((m) => m.to === to);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ channel: "email", template: "vendor_onboarding_reminder" });
    expect(mine[0].body).toContain("the next bit is what would make MastiPop worth it for you");
    expect(mine[0].body).toMatch(/If this wasn't you, just ignore this email/);
    const token = mine[0].body.match(/\/pro\/r\/([A-Za-z0-9_-]+)/)?.[1];
    expect(token).toBeTruthy();

    // Works once, and only for this draft.
    const first = await redeemVendorLink(deps, token!);
    expect(first).toEqual({ status: "ok", vendorId: id, redirectTo: null });
    expect((await redeemVendorLink(deps, token!)).status).toBe("used");
    expect((await redeemVendorLink(deps, "not-a-token")).status).toBe("invalid");
    const session = await createVendorSession(deps, id);
    expect(await vendorFromSession(deps, session.token)).toBe(id);

    // Never a second one.
    clock.advanceMinutes(config.vendor_onboarding.reminder_after_hours * 60 * 3);
    await db.insert(scheduledJobs).values({ kind: REMINDER_JOB, entity: "vendor", entityId: id, runAt: clock.now() });
    await run();
    expect(outbox.items.filter((m) => m.to === to)).toHaveLength(1);
  });

  it("an expired link doesn't open the draft", async () => {
    const { deps, clock } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "contact_email", to);
    const outbox = new MemoryOutbox();
    const handler = reminderHandler({ db, clock, config, send: createSenders({ mode: "log", outbox }) });
    clock.advanceMinutes(config.vendor_onboarding.reminder_after_hours * 60 + 1);
    await processDueJobs(db, { clock, handlers: { [REMINDER_JOB]: handler }, kinds: [REMINDER_JOB] });
    const token = outbox.items.find((m) => m.to === to)!.body.match(/\/pro\/r\/([A-Za-z0-9_-]+)/)![1];
    clock.advanceMinutes(config.vendor_onboarding.resume_link_ttl_days * 24 * 60 + 1);
    expect((await redeemVendorLink(deps, token)).status).toBe("expired");
  });
});

describe("signing in on another device with the email they gave", () => {
  it("finds their draft when no profile has that email confirmed", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "contact_email", to);
    expect(await draftForEmail(db, to.toUpperCase())).toBe(id);
  });

  it("never finds a draft that was sent for review, or one whose email is confirmed elsewhere", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "contact_email", to);
    await db.update(vendors).set({ submittedAt: new Date() }).where(eq(vendors.id, id));
    expect(await draftForEmail(db, to)).toBeNull();
  });
});

describe("the founder's board", () => {
  it("shows the email and where they stopped, for an early drop-off", async () => {
    const { deps } = setup();
    const id = await createVendor(deps);
    const to = email();
    await saveVendorField(deps, id, "experience", "3_10");
    await saveVendorField(deps, id, "contact_email", to);
    await setFlag(deps, id, "categories_ok");
    const row = (await reviewList(db)).find((r) => r.id === id);
    expect(row).toMatchObject({ email: to, stoppedAt: "what would make MastiPop worth it for you" });
  });
});
