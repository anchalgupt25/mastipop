// Chat logs for the founder (flow 09, Chats, decisions 2026-12-21): every family's chat with Mia and
// every pro's, so the founder can read, judge and improve them in the pilot. Read-only, founder-only.
// Families: the intake chat (messages thread host:<intake session>) plus what MastiPop emailed them.
// Pros: the sign-up chat (thread vendor:<id>), every alert sent to their email or phone, and each job
// ask with the price sent, their taps and words, and every state change.
import { and, asc, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, hosts, intakeSessions, messages, quoteItems, quoteRequests, transitions, vendors, type OfferSize } from "@/db/schema";
import { bookingRef } from "@/server/package-review";

export const LIST_LIMIT = 200;
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// ---------- families ----------

export interface HostChatRow {
  sessionId: string;
  bookingId: string;
  ref: string;
  name: string | null;
  email: string | null;
  bookingState: string;
  partyDate: string | null;
  messages: number;
  startedAt: Date;
  lastAt: Date;
}

/** Families who chatted with Mia, latest first. `query` matches the parent's name or email. */
export async function listHostChats(db: Database, cfg: Config, query = ""): Promise<HostChatRow[]> {
  const q = query.trim();
  const stats = db
    .select({
      thread: messages.thread,
      n: sql<number>`count(*)::int`.as("n"),
      first: sql<Date>`min(${messages.createdAt})`.as("first"),
      last: sql<Date>`max(${messages.createdAt})`.as("last"),
    })
    .from(messages)
    .where(and(eq(messages.channel, "web"), sql`${messages.thread} like 'host:%'`))
    .groupBy(messages.thread)
    .as("stats");
  const rows = await db
    .select({
      sessionId: intakeSessions.id,
      bookingId: bookings.id,
      name: hosts.name,
      email: hosts.email,
      state: bookings.state,
      partyDate: bookings.partyDate,
      n: stats.n,
      first: stats.first,
      last: stats.last,
    })
    .from(stats)
    .innerJoin(intakeSessions, sql`${stats.thread} = 'host:' || ${intakeSessions.id}::text`)
    .innerJoin(bookings, eq(bookings.id, intakeSessions.bookingId))
    .leftJoin(hosts, eq(hosts.id, sql`coalesce(${intakeSessions.hostId}, ${bookings.hostId})`))
    .where(q ? or(ilike(hosts.name, like(q)), ilike(hosts.email, like(q)), ...refMatch(cfg, q, sql`${bookings.id}::text`)) : undefined)
    .orderBy(desc(stats.last))
    .limit(LIST_LIMIT);
  return rows.map((r) => ({
    sessionId: r.sessionId,
    bookingId: r.bookingId,
    ref: bookingRef(cfg, r.bookingId),
    name: r.name,
    email: r.email,
    bookingState: r.state,
    partyDate: r.partyDate,
    messages: r.n,
    startedAt: new Date(r.first),
    lastAt: new Date(r.last),
  }));
}

/** "#MP-1A2B3C" or "1a2b3c": the booking ref is the first 6 characters of the booking id. */
function refMatch(cfg: Config, q: string, idText: ReturnType<typeof sql>) {
  const m = q.replace(/^#/, "").toUpperCase().replace(cfg.host_payments.memo_prefix.toUpperCase(), "").match(/^[0-9A-F]{4,6}$/);
  return m ? [ilike(idText, `${m[0].toLowerCase()}%`)] : [];
}

export type ChatLine =
  | { kind: "chat"; at: Date; from: "mia" | "them"; text: string }
  | { kind: "sent"; at: Date; channel: string; template: string | null; subject: string | null; text: string; mode: string };

export interface HostChat extends Omit<HostChatRow, "messages" | "startedAt" | "lastAt"> {
  lines: ChatLine[];
}

/** One family's chat with Mia, oldest first, with what MastiPop emailed or texted them in between. */
export async function hostChat(db: Database, cfg: Config, sessionId: string): Promise<HostChat | null> {
  const [s] = await db
    .select({ sessionId: intakeSessions.id, bookingId: bookings.id, name: hosts.name, email: hosts.email, phone: hosts.phone, state: bookings.state, partyDate: bookings.partyDate })
    .from(intakeSessions)
    .innerJoin(bookings, eq(bookings.id, intakeSessions.bookingId))
    .leftJoin(hosts, eq(hosts.id, sql`coalesce(${intakeSessions.hostId}, ${bookings.hostId})`))
    .where(eq(intakeSessions.id, sessionId));
  if (!s) return null;
  const chat = await db.select().from(messages).where(eq(messages.thread, `host:${sessionId}`)).orderBy(asc(messages.createdAt), asc(messages.id));
  const addresses = [s.email ? `email:${s.email}` : null, s.phone ? `sms:${s.phone}` : null, s.phone ? `whatsapp:${s.phone}` : null].filter((x): x is string => !!x);
  // What we sent them, from the start of this chat (a returning parent's older chats stay with those).
  const since = chat[0]?.createdAt ?? new Date(0);
  const sent = addresses.length
    ? await db
        .select()
        .from(messages)
        .where(and(inArray(messages.thread, addresses), eq(messages.direction, "out"), gte(messages.createdAt, since), sql`coalesce(${messages.template}, '') <> 'signin_code'`))
        .orderBy(asc(messages.createdAt))
    : [];
  return {
    sessionId: s.sessionId,
    bookingId: s.bookingId,
    ref: bookingRef(cfg, s.bookingId),
    name: s.name,
    email: s.email,
    bookingState: s.state,
    partyDate: s.partyDate,
    lines: merge([
      ...chat.map((m): ChatLine => ({ kind: "chat", at: m.createdAt, from: m.direction === "out" ? "mia" : "them", text: m.body })),
      ...sent.map((m): ChatLine => ({ kind: "sent", at: m.createdAt, channel: m.channel, template: m.template, subject: m.subject, text: m.body, mode: m.mode })),
    ]),
  };
}

// ---------- pros ----------

export interface ProChatRow {
  vendorId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  state: string;
  chatMessages: number;
  jobAsks: number;
  lastAt: Date | null;
}

const proName = sql<string>`coalesce(nullif(${vendors.businessName}, ''), nullif(${vendors.displayName}, ''), nullif(${vendors.contactName}, ''), 'Unnamed pro')`;

/** Pros who chatted with Mia or were asked about a job, latest first. `query` matches name, email or phone. */
export async function listProChats(db: Database, query = ""): Promise<ProChatRow[]> {
  const q = query.trim();
  const digits = q.replace(/\D/g, "");
  const chatN = sql<number>`(select count(*)::int from ${messages} m where m.thread = 'vendor:' || "vendors"."id"::text)`;
  const asksN = sql<number>`(select count(*)::int from ${quoteRequests} r where r.vendor_id = "vendors"."id")`;
  const last = sql<Date | null>`greatest(
    (select max(m.created_at) from ${messages} m where m.thread = 'vendor:' || "vendors"."id"::text),
    (select max(r.updated_at) from ${quoteRequests} r where r.vendor_id = "vendors"."id"))`;
  const rows = await db
    .select({ vendorId: vendors.id, name: proName, contactName: vendors.contactName, email: sql<string | null>`coalesce(${vendors.email}, ${vendors.contactEmail})`, phone: vendors.phone, state: vendors.onboardingState, chatN, asksN, last })
    .from(vendors)
    .where(
      and(
        eq(vendors.testData, false),
        sql`(${chatN} > 0 or ${asksN} > 0)`,
        q
          ? or(
              ilike(vendors.businessName, like(q)),
              ilike(vendors.displayName, like(q)),
              ilike(vendors.contactName, like(q)),
              ilike(vendors.email, like(q)),
              ilike(vendors.contactEmail, like(q)),
              ...(digits.length >= 4 ? [ilike(vendors.phone, like(digits))] : []),
            )
          : undefined,
      ),
    )
    .orderBy(sql`${last} desc nulls last`)
    .limit(LIST_LIMIT);
  return rows.map((r) => ({ vendorId: r.vendorId, name: r.name, contactName: r.contactName, email: r.email, phone: r.phone, state: r.state, chatMessages: r.chatN, jobAsks: r.asksN, lastAt: r.last ? new Date(r.last) : null }));
}

export interface JobAskLog {
  requestId: string;
  bookingId: string;
  ref: string;
  area: string;
  state: string;
  sentAt: Date;
  replyBy: Date;
  offerSizes: OfferSize[];
  freeThatDay: boolean | null;
  confirmedAt: Date | null;
  answers: { answer: string; changes: string | null; changeSize: string | null; familyWords: string | null }[];
  steps: { at: Date; from: string; to: string; actor: string; reason: string | null }[];
}

export interface ProChat {
  vendorId: string;
  sheetId: string | null;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  state: string;
  lines: ChatLine[];
  asks: JobAskLog[];
}

/** One pro's chat with Mia, every message sent to them, and each job ask in full. */
export async function proChat(db: Database, cfg: Config, vendorId: string): Promise<ProChat | null> {
  const [v] = await db
    .select({ id: vendors.id, sheetId: vendors.sheetId, name: proName, contactName: vendors.contactName, email: vendors.email, contactEmail: vendors.contactEmail, phone: vendors.phone, state: vendors.onboardingState })
    .from(vendors)
    .where(eq(vendors.id, vendorId));
  if (!v) return null;
  const chat = await db.select().from(messages).where(eq(messages.thread, `vendor:${vendorId}`)).orderBy(asc(messages.createdAt), asc(messages.id));
  const emails = [...new Set([v.email, v.contactEmail].filter((x): x is string => !!x))];
  const addresses = [...emails.map((e) => `email:${e}`), ...(v.phone ? [`sms:${v.phone}`, `whatsapp:${v.phone}`] : [])];
  const sent = addresses.length
    ? await db
        .select()
        .from(messages)
        .where(and(inArray(messages.thread, addresses), eq(messages.direction, "out"), sql`coalesce(${messages.template}, '') <> 'signin_code'`))
        .orderBy(asc(messages.createdAt))
    : [];

  const reqs = await db.select().from(quoteRequests).where(eq(quoteRequests.vendorId, vendorId)).orderBy(desc(quoteRequests.sentAt));
  const ids = reqs.map((r) => r.id);
  const items = ids.length ? await db.select().from(quoteItems).where(inArray(quoteItems.quoteRequestId, ids)).orderBy(asc(quoteItems.createdAt)) : [];
  const steps = ids.length
    ? await db.select().from(transitions).where(and(eq(transitions.entity, "quote_request"), inArray(transitions.entityId, ids))).orderBy(asc(transitions.at))
    : [];

  return {
    vendorId: v.id,
    sheetId: v.sheetId,
    name: v.name,
    contactName: v.contactName,
    email: v.email ?? v.contactEmail,
    phone: v.phone,
    state: v.state,
    lines: merge([
      ...chat.map((m): ChatLine => ({ kind: "chat", at: m.createdAt, from: m.direction === "out" ? "mia" : "them", text: m.body })),
      ...sent.map((m): ChatLine => ({ kind: "sent", at: m.createdAt, channel: m.channel, template: m.template, subject: m.subject, text: m.body, mode: m.mode })),
    ]),
    asks: reqs.map((r) => ({
      requestId: r.id,
      bookingId: r.bookingId,
      ref: bookingRef(cfg, r.bookingId),
      area: r.area,
      state: r.state,
      sentAt: r.sentAt,
      replyBy: r.replyBy,
      offerSizes: r.offerSizes ?? [],
      freeThatDay: r.freeThatDay,
      confirmedAt: r.confirmedAt,
      answers: items
        .filter((i) => i.quoteRequestId === r.id)
        .map((i) => ({ answer: i.answer, changes: i.changes, changeSize: i.changeSize, familyWords: i.familyWords })),
      steps: steps.filter((t) => t.entityId === r.id).map((t) => ({ at: t.at, from: t.fromState, to: t.toState, actor: t.actor, reason: t.reason })),
    })),
  };
}

/** Oldest first; for the same moment, the chat line before what was sent. */
function merge(lines: ChatLine[]): ChatLine[] {
  return lines.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === b.kind ? 0 : a.kind === "chat" ? -1 : 1));
}
