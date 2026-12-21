// Flow 09, Chats (decisions 2026-12-21): the founder reads every family's and every pro's chat with
// Mia. Lists filter by name, email (and phone or booking #); a pro's log shows each job ask with the
// price sent, their answers and every step, plus what was sent to them. Sign-in codes never show.
import { afterAll, describe, expect, it } from "vitest";
import { config } from "@/config";
import { bookings, hosts, inspirationPhotos, intakeSessions, messages, quoteItems, quoteRequests, transitions, vendors } from "@/db/schema";
import { hostChat, listHostChats, listProChats, proChat } from "@/ops/chats";
import { bookingRef } from "@/server/package-review";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);
const run = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
const at = (min: number) => new Date(Date.UTC(2026, 11, 21, 18, min));

async function family(name: string) {
  const email = `${name.toLowerCase()}-${run}@example.com`;
  const [h] = await db.insert(hosts).values({ name: `${name} ${run}`, email }).returning({ id: hosts.id });
  const [b] = await db.insert(bookings).values({ hostId: h.id, state: "PACKAGE_REVIEW" }).returning({ id: bookings.id });
  const [s] = await db.insert(intakeSessions).values({ bookingId: b.id, hostId: h.id }).returning({ id: intakeSessions.id });
  return { email, bookingId: b.id, sessionId: s.id };
}

describe("family chats", () => {
  it("lists families who chatted, filters by name, email or booking #, and shows the chat in order with what we sent", async () => {
    const f = await family("Priya");
    const other = await family("Meera");
    await db.insert(messages).values([
      { thread: `host:${f.sessionId}`, direction: "out", channel: "web", body: "Hi, I'm Mia. Who is the party for?", mode: "log", createdAt: at(0) },
      { thread: `host:${f.sessionId}`, direction: "in", channel: "web", body: "My son Arjun, turning 5", mode: "log", createdAt: at(1) },
      { thread: `email:${f.email}`, direction: "out", channel: "email", template: "signin_code", subject: "123456 is your code", body: "123456", toAddress: f.email, mode: "log", createdAt: at(2) },
      { thread: `email:${f.email}`, direction: "out", channel: "email", template: "package_on_its_way", subject: "Your package is on its way", body: "Within 48 hours.", toAddress: f.email, mode: "log", createdAt: at(3) },
      { thread: `host:${other.sessionId}`, direction: "in", channel: "web", body: "Baby shower", mode: "log", createdAt: at(5) },
    ]);

    const byName = await listHostChats(db, config, `Priya ${run}`);
    expect(byName.map((r) => r.sessionId)).toEqual([f.sessionId]);
    expect(byName[0]).toMatchObject({ email: f.email, messages: 2, bookingState: "PACKAGE_REVIEW", ref: bookingRef(config, f.bookingId) });
    expect((await listHostChats(db, config, `meera-${run}@EXAMPLE`)).map((r) => r.sessionId)).toEqual([other.sessionId]);
    expect((await listHostChats(db, config, `#${bookingRef(config, f.bookingId)}`)).map((r) => r.sessionId)).toContain(f.sessionId);
    expect(await listHostChats(db, config, `nobody-${run}`)).toEqual([]);

    const chat = (await hostChat(db, config, f.sessionId))!;
    expect(chat.lines.map((l) => (l.kind === "chat" ? `${l.from}: ${l.text}` : `sent ${l.channel}: ${l.subject}`))).toEqual([
      "mia: Hi, I'm Mia. Who is the party for?",
      "them: My son Arjun, turning 5",
      "sent email: Your package is on its way",
    ]);
  });
});

describe("pro chats", () => {
  it("shows the sign-up chat, the job ask with its price and answers, every step, and what was sent", async () => {
    const phone = `+1555${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`;
    const [v] = await db
      .insert(vendors)
      .values({ businessName: `Kavya Balloons ${run}`, contactName: "Kavya", email: `kavya-${run}@example.com`, phone, onboardingState: "APPROVED", categories: ["decor"] })
      .returning({ id: vendors.id });
    const [quiet] = await db.insert(vendors).values({ businessName: `Never Chatted ${run}`, onboardingState: "APPROVED" }).returning({ id: vendors.id });
    const f = await family("Anita");
    const [photo] = await db.insert(inspirationPhotos).values({ bookingId: f.bookingId, area: "decor", storagePath: `t/${run}.jpg`, contentType: "image/jpeg", sha256: run }).returning({ id: inspirationPhotos.id });
    const [r] = await db
      .insert(quoteRequests)
      .values({
        bookingId: f.bookingId,
        area: "decor",
        vendorId: v.id,
        state: "CONFIRMED",
        sentAt: at(10),
        replyBy: at(130),
        freeThatDay: true,
        confirmedAt: at(40),
        offerSizes: [
          { key: "full_cents", cents: 55000, pkgId: "p1", setup: "Full garden set", by: "mia" },
          { key: "backdrop_cents", cents: 30000, pkgId: "p2", setup: "Backdrop and stand", by: "rule" },
        ],
      })
      .returning({ id: quoteRequests.id });
    await db.insert(quoteItems).values({ quoteRequestId: r.id, inspirationPhotoId: photo.id, answer: "with_changes", changes: "Pastel balloons, not gold", changeSize: "small", familyWords: "Our pro will use pastel balloons instead of gold." });
    await db.insert(transitions).values([
      { entity: "quote_request", entityId: r.id, fromState: "SENT", toState: "ANSWERED", actor: "vendor", at: at(30) },
      { entity: "quote_request", entityId: r.id, fromState: "ANSWERED", toState: "CONFIRMED", actor: "vendor", at: at(40) },
    ]);
    await db.insert(messages).values([
      { thread: `vendor:${v.id}`, direction: "out", channel: "web", body: "Tell me about your work", mode: "log", createdAt: at(0) },
      { thread: `vendor:${v.id}`, direction: "in", channel: "web", body: "I do balloon decor", mode: "log", createdAt: at(1) },
      { thread: `sms:${phone}`, direction: "out", channel: "sms", template: "signin_code", body: "111111 is your MastiPop code.", toAddress: phone, mode: "log", createdAt: at(5) },
      { thread: `sms:${phone}`, direction: "out", channel: "sms", template: "quote_request", body: "New decor job for $550 on Sat, Jan 9", toAddress: phone, mode: "log", createdAt: at(10) },
    ]);

    const list = await listProChats(db, `Kavya Balloons ${run}`);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ vendorId: v.id, chatMessages: 2, jobAsks: 1 });
    expect((await listProChats(db, `kavya-${run}@example.com`)).map((x) => x.vendorId)).toEqual([v.id]);
    expect((await listProChats(db, phone.slice(-7))).map((x) => x.vendorId)).toContain(v.id);
    expect((await listProChats(db, `Never Chatted ${run}`)).map((x) => x.vendorId)).not.toContain(quiet.id);

    const chat = (await proChat(db, config, v.id))!;
    expect(chat.lines.map((l) => (l.kind === "chat" ? `${l.from}: ${l.text}` : `sent ${l.channel} ${l.template}`))).toEqual(["mia: Tell me about your work", "them: I do balloon decor", "sent sms quote_request"]);
    expect(chat.asks).toHaveLength(1);
    expect(chat.asks[0]).toMatchObject({ ref: bookingRef(config, f.bookingId), state: "CONFIRMED", freeThatDay: true });
    expect(chat.asks[0].offerSizes.map((s) => [s.key, s.cents, s.by])).toEqual([
      ["full_cents", 55000, "mia"],
      ["backdrop_cents", 30000, "rule"],
    ]);
    expect(chat.asks[0].answers).toEqual([{ answer: "with_changes", changes: "Pastel balloons, not gold", changeSize: "small", familyWords: "Our pro will use pastel balloons instead of gold." }]);
    expect(chat.asks[0].steps.map((s) => `${s.from}→${s.to}`)).toEqual(["SENT→ANSWERED", "ANSWERED→CONFIRMED"]);
  });
});
