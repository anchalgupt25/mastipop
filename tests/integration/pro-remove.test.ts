// Removing a pro from the ops console (decisions 2026-12-07). A pro with no jobs, offers or payouts is
// deleted for good: profile, photos, chat, sign-ins and codes. A pro with any job history is hidden
// instead: contact details, photos, chat and sign-ins go, but jobs, payouts and the state log stay.
// Either way they leave every board and the package builder, can't sign in, and the same phone or
// email can sign up again. The founder's action is logged.
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { config } from "@/config";
import {
  authDevices,
  bookings,
  emailCodes,
  funnelEvents,
  hosts,
  jobs,
  messages,
  opsAudit,
  portfolioItems,
  prevettingReports,
  scheduledJobs,
  transitions,
  vendorCodes,
  vendorDocuments,
  vendorPackages,
  vendorReviewNotes,
  vendorServices,
  vendorSources,
  vendors,
} from "@/db/schema";
import { removalPreview, removePro } from "@/ops/remove-pro";
import { reviewList } from "@/ops/pro-review";
import { loadOffers } from "@/package/store";
import { FakeClock } from "@/time";
import { MemoryMediaStore } from "@/vendor/media";
import { savePhone } from "@/vendor/onboarding";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

let n = 0;
function setup() {
  const clock = new FakeClock(new Date("2026-12-07T18:00:00Z"));
  const media = new MemoryMediaStore();
  return { clock, media, deps: { db, clock, media } };
}

/** An approved pro with photos, a permit, prices, chat, a review note, a sign-in and pending timers. */
async function fullPro(clock: FakeClock, media: MemoryMediaStore) {
  const tag = `${Date.now()}${n++}`;
  const phone = `+1555${tag.slice(-7)}`;
  const email = `remove${tag}@example.com`;
  const [v] = await db
    .insert(vendors)
    .values({
      contactName: "Meena Rao",
      legalName: "Meena Rao",
      businessName: "Example Balloons",
      displayName: "Example Balloons",
      city: "Fremont",
      categories: ["decor"],
      phone,
      phoneVerifiedAt: clock.now(),
      email,
      emailVerifiedAt: clock.now(),
      zelle: phone,
      story: "I started with my daughter's party.",
      studioAddress: "12 Lotus Ct, Fremont, CA 94538",
      onboardingState: "APPROVED",
      submittedAt: clock.now(),
    })
    .returning({ id: vendors.id });
  const id = v.id;
  await db.insert(vendorSources).values({ vendorId: id, kind: "instagram", urlOrFile: "https://www.instagram.com/example.balloons" });
  const [svc] = await db.insert(vendorServices).values({ vendorId: id, category: "decor" }).returning({ id: vendorServices.id });
  await db.insert(vendorPackages).values({ serviceId: svc.id, name: "Balloon arch", priceRule: "flat", baseCents: 30000, confirmedAt: clock.now() });
  const photo = `vendors/${id}/arch.jpg`;
  const permit = `vendors/${id}/permit.pdf`;
  await media.put(photo, new Uint8Array([0xff, 0xd8, 0xff]));
  await media.put(permit, new Uint8Array([0x25, 0x50]));
  await db.insert(portfolioItems).values({ vendorId: id, serviceId: svc.id, storagePath: photo, contentType: "image/jpeg", sha256: tag });
  const [doc] = await db.insert(vendorDocuments).values({ vendorId: id, kind: "retail_permit", storagePath: permit, contentType: "application/pdf" }).returning({ id: vendorDocuments.id });
  await db.insert(vendorReviewNotes).values({ vendorId: id, author: "founder", kind: "message", body: "Lovely arches.", documentId: doc.id });
  await db.insert(prevettingReports).values({ vendorId: id, checks: [], overall: "pass" });
  await db.insert(vendorCodes).values({ channel: "sms", destination: phone, purpose: "signin", vendorId: id, expiresAt: clock.now() });
  await db.insert(emailCodes).values({ email, codeHash: "x", expiresAt: clock.now() });
  await db.insert(authDevices).values({ userKind: "vendor", userId: id, tokenHash: `t${tag}`, expiresAt: new Date(clock.now().getTime() + 86_400_000) });
  await db.insert(messages).values([
    { thread: `vendor:${id}`, direction: "in", channel: "web", body: "My number is 408 555 0100", mode: "log" },
    { thread: `sms:${phone}`, direction: "out", channel: "sms", toAddress: phone, body: "You're approved", mode: "log" },
    { thread: `email:${email}`, direction: "out", channel: "email", toAddress: email, body: "You're approved", mode: "log" },
  ]);
  await db.insert(funnelEvents).values({ sessionId: id, event: "otp_verified", source: "server" });
  await db.insert(scheduledJobs).values({ kind: "vendor_reminder", entity: "vendor", entityId: id, runAt: new Date(clock.now().getTime() + 3_600_000) });
  await db.insert(transitions).values({ entity: "vendor", entityId: id, fromState: "IN_REVIEW", toState: "APPROVED", actor: "founder" });
  return { id, phone, email, photo, permit };
}

const count = async (q: Promise<{ n: number }[]>) => (await q)[0].n;
const rowsFor = (table: { vendorId: unknown } & object, id: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  count(db.select({ n: sql<number>`count(*)::int` }).from(table as any).where(eq((table as any).vendorId, id)));

async function giveJob(vendorId: string) {
  const [b] = await db.insert(bookings).values({}).returning({ id: bookings.id });
  await db.insert(jobs).values({ bookingId: b.id, category: "decor", vendorId });
}

describe("removing a pro with no jobs", () => {
  it("previews a full delete, naming the pro", async () => {
    const { clock, media } = setup();
    const p = await fullPro(clock, media);
    expect(await removalPreview(db, p.id)).toEqual({ ok: true, name: "Meena Rao", business: "Example Balloons", mode: "delete" });
  });

  it("deletes the profile, photos, chat, sign-ins and codes, and logs who did it", async () => {
    const { clock, media, deps } = setup();
    const p = await fullPro(clock, media);
    const r = await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    expect(r).toEqual({ ok: true, mode: "delete", filesLeft: 0 });

    expect(await db.select().from(vendors).where(eq(vendors.id, p.id))).toEqual([]);
    for (const t of [vendorSources, vendorServices, portfolioItems, vendorDocuments, vendorReviewNotes, prevettingReports, vendorCodes]) expect(await rowsFor(t, p.id)).toBe(0);
    expect(media.files.has(p.photo)).toBe(false);
    expect(media.files.has(p.permit)).toBe(false);
    const threads = [`vendor:${p.id}`, `sms:${p.phone}`, `email:${p.email}`];
    for (const thread of threads) expect(await db.select().from(messages).where(eq(messages.thread, thread))).toEqual([]);
    expect(await db.select().from(emailCodes).where(eq(emailCodes.email, p.email))).toEqual([]);
    expect(await db.select().from(authDevices).where(and(eq(authDevices.userKind, "vendor"), eq(authDevices.userId, p.id)))).toEqual([]);
    expect(await db.select().from(funnelEvents).where(eq(funnelEvents.sessionId, p.id))).toEqual([]);
    expect(await db.select().from(scheduledJobs).where(eq(scheduledJobs.entityId, p.id))).toEqual([]);

    const [log] = await db.select().from(opsAudit).where(and(eq(opsAudit.action, "pro_deleted"), eq(opsAudit.entityId, p.id)));
    expect(log.actor).toBe("ops@example.com");
    expect(JSON.stringify(log.detail)).not.toContain(p.phone);
    expect(JSON.stringify(log.detail)).not.toContain(p.email);
  });

  it("leaves messages to an email a host also uses", async () => {
    const { clock, media, deps } = setup();
    const p = await fullPro(clock, media);
    await db.insert(hosts).values({ email: p.email });
    await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    expect((await db.select().from(messages).where(eq(messages.thread, `email:${p.email}`))).length).toBe(1);
    await db.delete(hosts).where(eq(hosts.email, p.email));
  });

  it("lets the same phone sign up again", async () => {
    const { clock, media, deps } = setup();
    const p = await fullPro(clock, media);
    await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    const [fresh] = await db.insert(vendors).values({}).returning({ id: vendors.id });
    const r = await savePhone({ db, clock, config } as never, fresh.id, p.phone.slice(2));
    expect(r.ok).toBe(true);
    await db.update(vendors).set({ phone: null }).where(eq(vendors.id, fresh.id));
  });
});

describe("removing a pro with job history", () => {
  it("previews a hide, not a delete", async () => {
    const { clock, media } = setup();
    const p = await fullPro(clock, media);
    await giveJob(p.id);
    expect(await removalPreview(db, p.id)).toMatchObject({ ok: true, mode: "hide" });
  });

  it("wipes contact details, photos, chat and sign-ins but keeps jobs, prices and the state log", async () => {
    const { clock, media, deps } = setup();
    const p = await fullPro(clock, media);
    await giveJob(p.id);
    const r = await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    expect(r).toEqual({ ok: true, mode: "hide", filesLeft: 0 });

    const [v] = await db.select().from(vendors).where(eq(vendors.id, p.id));
    expect(v.removedAt).toEqual(clock.now());
    expect(v.removedBy).toBe("ops@example.com");
    expect([v.phone, v.phoneVerifiedAt, v.email, v.emailVerifiedAt, v.zelle, v.legalName, v.contactName, v.story, v.studioAddress]).toEqual([null, null, null, null, null, null, null, null, null]);
    expect(v.businessName).toBe("Example Balloons");

    expect((await db.select().from(jobs).where(eq(jobs.vendorId, p.id))).length).toBe(1);
    expect(await rowsFor(vendorServices, p.id)).toBe(1);
    expect((await db.select().from(transitions).where(eq(transitions.entityId, p.id))).length).toBe(1);
    for (const t of [vendorSources, portfolioItems, vendorDocuments, vendorReviewNotes, prevettingReports, vendorCodes]) expect(await rowsFor(t, p.id)).toBe(0);
    expect(media.files.size).toBe(0);
    expect(await db.select().from(messages).where(eq(messages.thread, `vendor:${p.id}`))).toEqual([]);
    expect(await db.select().from(authDevices).where(and(eq(authDevices.userKind, "vendor"), eq(authDevices.userId, p.id)))).toEqual([]);
    expect((await db.select().from(opsAudit).where(and(eq(opsAudit.action, "pro_hidden"), eq(opsAudit.entityId, p.id)))).length).toBe(1);
  });

  it("is gone from the New pros board and the package builder", async () => {
    const { clock, media, deps } = setup();
    const p = await fullPro(clock, media);
    await giveJob(p.id);
    expect((await loadOffers(db, { includeSample: false })).some((o) => o.vendorId === p.id)).toBe(true);
    await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    expect((await reviewList(db)).some((r) => r.id === p.id)).toBe(false);
    expect((await loadOffers(db, { includeSample: false })).some((o) => o.vendorId === p.id)).toBe(false);
  });
});

describe("what can't be removed", () => {
  it("refuses sample pros, workbook pros, unknown ids and pros already removed", async () => {
    const { clock, media, deps } = setup();
    const [sample] = await db.insert(vendors).values({ sample: true, contactName: "Sample" }).returning({ id: vendors.id });
    const [sheet] = await db.insert(vendors).values({ sheetId: `VX${n++}${Date.now() % 10000}`, contactName: "Sheet" }).returning({ id: vendors.id });
    for (const id of [sample.id, sheet.id, "00000000-0000-0000-0000-000000000000", "not-a-uuid"]) {
      expect((await removePro(deps, { vendorId: id, actor: "ops@example.com" })).ok).toBe(false);
      expect((await removalPreview(db, id)).ok).toBe(false);
    }
    const p = await fullPro(clock, media);
    await giveJob(p.id);
    await removePro(deps, { vendorId: p.id, actor: "ops@example.com" });
    expect(await removePro(deps, { vendorId: p.id, actor: "ops@example.com" })).toEqual({ ok: false, reason: "This pro was already removed." });
    await db.delete(vendors).where(eq(vendors.id, sample.id));
    await db.delete(vendors).where(eq(vendors.id, sheet.id));
  });

  it("chat and the pre-vetting report stay append-only outside a removal", async () => {
    const { clock, media } = setup();
    const p = await fullPro(clock, media);
    const why = (q: Promise<unknown>) => q.then(() => "deleted", (e: Error & { cause?: Error }) => String(e.cause?.message ?? e.message));
    expect(await why(db.delete(messages).where(eq(messages.thread, `vendor:${p.id}`)))).toMatch(/append-only/);
    expect(await why(db.delete(prevettingReports).where(eq(prevettingReports.vendorId, p.id)))).toMatch(/append-only/);
  });
});
