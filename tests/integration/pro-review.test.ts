// Flow 09 "Vendor approvals" (slice 3, part): the founder's New pros board. Pros who signed up in the
// app show with their dates and state; the founder approves, declines or asks for more, and the
// message reaches the pro the way they chose at sign-up (text or WhatsApp), plus email.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { MemoryOutbox, createSenders } from "@/adapters";
import { config } from "@/config";
import { transitions, vendorReviewNotes, vendorSources, vendors } from "@/db/schema";
import { askPro, approvePro, confirmPage, confirmPhoneByCall, declinePro, proReply, proReviewThread, reviewDetail, reviewList } from "@/ops/pro-review";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);
process.env.OPS_EMAILS = "ops@example.com";

let n = 0;
function setup() {
  const clock = new FakeClock(new Date("2026-12-03T18:00:00Z"));
  const outbox = new MemoryOutbox();
  const deps = { db, clock, config, send: createSenders({ mode: "log", outbox }) };
  return { clock, outbox, deps };
}

/** A pro who finished sign-up and is waiting for review, as submitForReview leaves them. */
async function submittedPro(clock: FakeClock, opts: { channel?: "sms" | "whatsapp"; state?: string; link?: boolean } = {}) {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db
    .insert(vendors)
    .values({
      createdAt: new Date(clock.now().getTime() - 86_400_000),
      lastActiveAt: clock.now(),
      contactName: "Meena Rao",
      businessName: "Example Balloons",
      city: "Fremont",
      categories: ["decor"],
      phone: `+1555${tag.slice(-7)}`,
      phoneVerifiedAt: clock.now(),
      email: `pro${tag}@example.com`,
      emailVerifiedAt: clock.now(),
      contactChannel: opts.channel ?? "sms",
      onboardingState: opts.state ?? "IN_REVIEW",
      submittedAt: opts.state === "PROFILE_DRAFT" ? null : clock.now(),
    })
    .returning({ id: vendors.id, phone: vendors.phone, email: vendors.email });
  if (opts.link) await db.insert(vendorSources).values({ vendorId: v.id, kind: "instagram", urlOrFile: "https://www.instagram.com/example.balloons" });
  return v as { id: string; phone: string; email: string };
}

const stateOf = async (id: string) => (await db.select({ s: vendors.onboardingState }).from(vendors).where(eq(vendors.id, id)))[0].s;

describe("the New pros board", () => {
  it("lists pros who signed up in the app with sign-up date, submitted date and state; not sample or workbook pros", async () => {
    const { clock } = setup();
    const waiting = await submittedPro(clock);
    const drafting = await submittedPro(clock, { state: "PROFILE_DRAFT" });
    const [sample] = await db.insert(vendors).values({ sample: true, contactName: "Sample", onboardingState: "APPROVED" }).returning({ id: vendors.id });
    const list = await reviewList(db);
    // Leave no stray sample pro behind: it would show as a blank row in /ops sample data.
    await db.delete(vendors).where(eq(vendors.id, sample.id));
    const row = list.find((r) => r.id === waiting.id)!;
    expect(row).toMatchObject({ name: "Meena Rao", business: "Example Balloons", city: "Fremont", state: "IN_REVIEW", channel: "sms" });
    expect(row.signedUpAt).toBeInstanceOf(Date);
    expect(row.submittedAt).toBeInstanceOf(Date);
    expect(list.find((r) => r.id === drafting.id)).toMatchObject({ state: "PROFILE_DRAFT", submittedAt: null });
    expect(list.some((r) => r.id === sample.id)).toBe(false);
  });

  it("the detail shows contact details, the review thread and the page to confirm", async () => {
    const { clock } = setup();
    const pro = await submittedPro(clock, { link: true });
    const d = (await reviewDetail(db, pro.id))!;
    expect(d).toMatchObject({ phone: pro.phone, email: pro.email, channel: "sms", zelle: null });
    expect(d.sources[0]).toMatchObject({ kind: "instagram", ownerChecked: false });
  });
});

describe("approve, decline, ask for more", () => {
  it("Ask for more moves the pro to Needs info and texts them the founder's words with a link back", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock);
    const r = await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Could you add a photo of a full venue setup?" });
    expect(r).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("NEEDS_INFO");
    const sms = outbox.items.find((m) => m.to === pro.phone)!;
    expect(sms).toMatchObject({ channel: "sms", template: "pro_review_question" });
    expect(sms.body).toContain("Could you add a photo of a full venue setup?");
    // The link signs them in, so it opens their own profile, not a new sign-up.
    expect(sms.body).toMatch(/\/pro\/signin$/);
    // Email too, since it really goes out while texting isn't set up.
    expect(outbox.items.find((m) => m.to === pro.email)).toMatchObject({ channel: "email", template: "pro_review_question" });
    const [note] = await proReviewThread(db, pro.id);
    expect(note).toMatchObject({ author: "founder", kind: "question", body: "Could you add a photo of a full venue setup?" });
    expect(note.sentVia).toEqual(["sms", "email"]);
    const [t] = await db.select().from(transitions).where(and(eq(transitions.entityId, pro.id), eq(transitions.toState, "NEEDS_INFO")));
    expect(t.actor).toBe("founder");
  });

  it("a ready-made message goes as its own template, with its fixed words", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock, { channel: "whatsapp" });
    expect(await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", presetId: "more_photos" })).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("NEEDS_INFO");
    const wa = outbox.items.find((m) => m.to === pro.phone)!;
    expect(wa).toMatchObject({ channel: "whatsapp", template: "pro_ask_more_photos" });
    expect(wa.body).toContain("Could you add 2 or 3 more photos of parties you did yourself?");
    const [note] = await proReviewThread(db, pro.id);
    expect(note).toMatchObject({ kind: "question", body: "Could you add 2 or 3 more photos of parties you did yourself? A full setup works best." });
    expect(await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", presetId: "not_a_preset" })).toMatchObject({ ok: false });
  });

  it("a pro who chose WhatsApp gets it on WhatsApp", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock, { channel: "whatsapp" });
    await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Which cities do you cover on Sundays?" });
    expect(outbox.items.find((m) => m.to === pro.phone)).toMatchObject({ channel: "whatsapp" });
  });

  it("an empty question is refused", async () => {
    const { clock, deps } = setup();
    const pro = await submittedPro(clock);
    expect(await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "  " })).toMatchObject({ ok: false });
    expect(await stateOf(pro.id)).toBe("IN_REVIEW");
  });

  it("the pro's reply goes back to review and tells the founder", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock);
    await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Do you do mandap decor?" });
    expect(await proReply(deps, { vendorId: pro.id, text: "Yes, I did three last year." })).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("IN_REVIEW");
    expect(outbox.items.find((m) => m.to === "ops@example.com")).toMatchObject({ template: "pro_replied" });
    const thread = await proReviewThread(db, pro.id);
    expect(thread.map((t) => [t.author, t.kind])).toEqual([
      ["founder", "question"],
      ["pro", "reply"],
    ]);
  });

  it("Approve makes the pro live and tells them; Decline is kind and final", async () => {
    const { clock, deps, outbox } = setup();
    const yes = await submittedPro(clock);
    expect(await approvePro(deps, { vendorId: yes.id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    expect(await stateOf(yes.id)).toBe("APPROVED");
    expect(outbox.items.find((m) => m.to === yes.phone)).toMatchObject({ template: "pro_approved" });

    const no = await submittedPro(clock);
    expect(await declinePro(deps, { vendorId: no.id, actor: "ops@example.com", note: "We have enough decorators in Fremont for now." })).toMatchObject({ ok: true });
    expect(await stateOf(no.id)).toBe("DECLINED");
    const msg = outbox.items.find((m) => m.to === no.phone && m.template === "pro_declined")!;
    expect(msg.body).toContain("We have enough decorators in Fremont for now.");
  });

  it("with the offer closed (2026-12-07), an approved pro is not made a founding pro and isn't told about it", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock);
    expect(await approvePro(deps, { vendorId: pro.id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    expect((await db.select({ u: vendors.foundingUntil }).from(vendors).where(eq(vendors.id, pro.id)))[0].u).toBeNull();
    expect(outbox.items.find((m) => m.to === pro.phone && m.template === "pro_approved")!.body).not.toMatch(/founding|\b0%/);
  });

  it("if the offer is switched on: the first pros approved become founding pros for a year, told so; once the spots are gone, approval is as usual", async () => {
    const { clock, deps, outbox } = setup();
    // Earlier runs share this database: leave exactly one founding spot.
    const [{ n: taken }] = await db.select({ n: sql<number>`count(*)::int` }).from(vendors).where(isNotNull(vendors.foundingUntil));
    const cfg = { ...config, founding_pros: { ...config.founding_pros, enabled: true, limit: taken + 1 } };
    const d = { ...deps, config: cfg };
    const first = await submittedPro(clock);
    const second = await submittedPro(clock);
    expect(await approvePro(d, { vendorId: first.id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    expect(await approvePro(d, { vendorId: second.id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    const until = async (id: string) => (await db.select({ u: vendors.foundingUntil }).from(vendors).where(eq(vendors.id, id)))[0].u;
    expect(await until(first.id)).toBe("2027-12-03");
    expect(await until(second.id)).toBeNull();
    const told = outbox.items.find((m) => m.to === first.phone && m.template === "pro_approved")!;
    expect(told.body).toContain("You're one of our founding pros: MastiPop keeps 0% of your price on parties booked until Dec 3, 2027.");
    expect(outbox.items.find((m) => m.to === second.phone && m.template === "pro_approved")!.body).not.toMatch(/founding/);
    expect((await reviewDetail(db, first.id))!.foundingUntil).toBe("2027-12-03");
  });

  it("a pro still waiting on their answer can't be approved until they reply (or the founder asks again)", async () => {
    const { clock, deps } = setup();
    const pro = await submittedPro(clock);
    await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "One more photo, please." });
    expect(await approvePro(deps, { vendorId: pro.id, actor: "ops@example.com" })).toMatchObject({ ok: false });
    // A second question while waiting is just another message.
    expect(await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Any of a cake table?" })).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("NEEDS_INFO");
  });

  it("a pro who is still signing up can be messaged, but not approved", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock, { state: "PROFILE_DRAFT" });
    expect(await approvePro(deps, { vendorId: pro.id, actor: "ops@example.com" })).toMatchObject({ ok: false });
    expect(await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Need a hand finishing your profile?" })).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("PROFILE_DRAFT");
    expect(outbox.items.find((m) => m.to === pro.phone)).toMatchObject({ template: "pro_review_message" });
  });

  it("Page confirmed records who checked the shared page", async () => {
    const { clock, deps } = setup();
    const pro = await submittedPro(clock, { link: true });
    const d = (await reviewDetail(db, pro.id))!;
    expect(await confirmPage(deps, { sourceId: d.sources[0].id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    const [s] = await db.select().from(vendorSources).where(eq(vendorSources.vendorId, pro.id));
    expect(s.ownerCheckedBy).toBe("ops@example.com");
    expect(s.ownerCheckedAt).not.toBeNull();
  });

  it("Number confirmed by call marks the phone confirmed; until then only email goes", async () => {
    const { clock, deps, outbox } = setup();
    const pro = await submittedPro(clock);
    await db.update(vendors).set({ phoneVerifiedAt: null }).where(eq(vendors.id, pro.id));
    expect((await reviewDetail(db, pro.id))!.phoneConfirmed).toBe(false);
    // Not confirmed: only email goes.
    await askPro(deps, { vendorId: pro.id, actor: "ops@example.com", text: "Is now a good time to call?" });
    expect(outbox.items.some((m) => m.to === pro.phone)).toBe(false);
    expect(await confirmPhoneByCall(deps, { vendorId: pro.id, actor: "ops@example.com" })).toMatchObject({ ok: true });
    expect((await reviewDetail(db, pro.id))!.phoneConfirmed).toBe(true);
  });

  it("a reply from a pro who wasn't asked anything is kept, and their state doesn't change", async () => {
    const { clock, deps } = setup();
    const pro = await submittedPro(clock);
    expect(await proReply(deps, { vendorId: pro.id, text: "Just checking in." })).toMatchObject({ ok: true });
    expect(await stateOf(pro.id)).toBe("IN_REVIEW");
    const notes = await db.select().from(vendorReviewNotes).where(eq(vendorReviewNotes.vendorId, pro.id));
    expect(notes).toHaveLength(1);
  });
});
