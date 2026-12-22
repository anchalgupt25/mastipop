// Host sign-in (flow 06 § Hosts): 6-digit email codes, single-use invite links, device sessions.
// Codes and tokens are stored only as keyed hashes. Every number comes from config.auth.
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { hmac, newCode, newToken, sameHash } from "./crypto";
import type { Senders } from "@/adapters";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { emailCodes, hostSessions, hosts, magicLinks } from "@/db/schema";
import type { Clock } from "@/time";

export interface AuthDeps {
  db: Database;
  clock: Clock;
  send: Senders;
  config: Config;
}

const minutes = (n: number) => n * 60_000;
const normaliseEmail = (e: string) => e.trim().toLowerCase();

async function upsertVerifiedHost(db: Database, email: string, at: Date, name?: string): Promise<string> {
  const [existing] = await db.select({ id: hosts.id }).from(hosts).where(sql`lower(${hosts.email}) = ${email}`);
  if (existing) {
    await db
      .update(hosts)
      .set({ emailVerifiedAt: sql`coalesce(${hosts.emailVerifiedAt}, ${at.toISOString()}::timestamptz)`, ...(name ? { name: sql`coalesce(${hosts.name}, ${name})` } : {}) })
      .where(eq(hosts.id, existing.id));
    return existing.id;
  }
  const [created] = await db.insert(hosts).values({ email, emailVerifiedAt: at, name }).returning({ id: hosts.id });
  return created.id;
}

async function lockedUntil(db: Database, email: string, now: Date): Promise<Date | null> {
  const [row] = await db
    .select({ lockedUntil: emailCodes.lockedUntil })
    .from(emailCodes)
    .where(and(sql`lower(${emailCodes.email}) = ${email}`, gt(emailCodes.lockedUntil, now)))
    .orderBy(desc(emailCodes.lockedUntil))
    .limit(1);
  return row?.lockedUntil ?? null;
}

export type SendResult = { status: "sent" } | { status: "rate_limited" } | { status: "locked"; minutes: number };

/** Same answer whether or not the email has an account (no enumeration). */
export async function sendEmailCode(deps: AuthDeps, input: { email: string; ip: string }): Promise<SendResult> {
  const email = normaliseEmail(input.email);
  const now = deps.clock.now();
  const a = deps.config.auth;

  const lock = await lockedUntil(deps.db, email, now);
  if (lock) return { status: "locked", minutes: Math.ceil((lock.getTime() - now.getTime()) / 60_000) };

  const hourAgo = new Date(now.getTime() - minutes(60));
  const [{ byEmail }] = await deps.db
    .select({ byEmail: sql<number>`count(*)::int` })
    .from(emailCodes)
    .where(and(sql`lower(${emailCodes.email}) = ${email}`, gt(emailCodes.createdAt, hourAgo)));
  const [{ byIp }] = await deps.db
    .select({ byIp: sql<number>`count(*)::int` })
    .from(emailCodes)
    .where(and(eq(emailCodes.ip, input.ip), gt(emailCodes.createdAt, hourAgo)));
  if (byEmail >= a.otp_max_sends_per_hour || byIp >= a.otp_max_sends_per_hour) return { status: "rate_limited" };

  const code = newCode(a.otp_digits);
  await deps.db
    .update(emailCodes)
    .set({ invalidatedAt: now })
    .where(and(sql`lower(${emailCodes.email}) = ${email}`, isNull(emailCodes.consumedAt), isNull(emailCodes.invalidatedAt)));
  await deps.db.insert(emailCodes).values({
    email,
    codeHash: hmac(`${email}:${code}`),
    ip: input.ip,
    createdAt: now,
    expiresAt: new Date(now.getTime() + minutes(a.otp_ttl_minutes)),
  });
  await deps.send.email({
    to: email,
    template: "signin_code",
    subject: `Your MastiPop code: ${code}`,
    body: `${code} is your MastiPop code. It expires in ${a.otp_ttl_minutes} minutes. Don't share it.`,
  });
  return { status: "sent" };
}

export type VerifyResult =
  | { status: "verified"; hostId: string }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "locked"; minutes: number };

export async function verifyEmailCode(deps: AuthDeps, input: { email: string; code: string }): Promise<VerifyResult> {
  const email = normaliseEmail(input.email);
  const now = deps.clock.now();
  const a = deps.config.auth;

  const lock = await lockedUntil(deps.db, email, now);
  if (lock) return { status: "locked", minutes: Math.ceil((lock.getTime() - now.getTime()) / 60_000) };

  const [row] = await deps.db
    .select()
    .from(emailCodes)
    .where(and(sql`lower(${emailCodes.email}) = ${email}`, isNull(emailCodes.consumedAt), isNull(emailCodes.invalidatedAt)))
    .orderBy(desc(emailCodes.createdAt))
    .limit(1);
  if (!row) return { status: "invalid" };
  if (row.expiresAt <= now) return { status: "expired" };

  if (!/^\d+$/.test(input.code.trim()) || !sameHash(row.codeHash, hmac(`${email}:${input.code.trim()}`))) {
    const attempts = row.attempts + 1;
    if (attempts >= a.otp_max_attempts) {
      await deps.db
        .update(emailCodes)
        .set({ attempts, lockedUntil: new Date(now.getTime() + minutes(a.otp_lockout_minutes)), invalidatedAt: now })
        .where(eq(emailCodes.id, row.id));
      return { status: "locked", minutes: a.otp_lockout_minutes };
    }
    await deps.db.update(emailCodes).set({ attempts }).where(eq(emailCodes.id, row.id));
    return { status: "invalid" };
  }

  // Single use: only one request can consume it.
  const claimed = await deps.db
    .update(emailCodes)
    .set({ consumedAt: now })
    .where(and(eq(emailCodes.id, row.id), isNull(emailCodes.consumedAt)))
    .returning({ id: emailCodes.id });
  if (!claimed.length) return { status: "invalid" };
  return { status: "verified", hostId: await upsertVerifiedHost(deps.db, email, now) };
}

// ---------- invite and resume links ----------

export async function createInviteLink(
  deps: Pick<AuthDeps, "db" | "clock" | "config">,
  input: { email: string; name?: string; city?: string; partyMonth?: string },
): Promise<{ token: string }> {
  const token = newToken();
  const now = deps.clock.now();
  const prefill: Record<string, string> = {};
  if (input.name) prefill.name = input.name;
  if (input.city) prefill.city = input.city;
  if (input.partyMonth) prefill.partyMonth = input.partyMonth;
  await deps.db.insert(magicLinks).values({
    purpose: "invite",
    tokenHash: hmac(`link:${token}`),
    email: normaliseEmail(input.email),
    prefill,
    createdAt: now,
    expiresAt: new Date(now.getTime() + deps.config.auth.host_invite_link_ttl_days * 24 * 3_600_000),
  });
  return { token };
}

/** A link to come back to an unfinished intake (the optional early save): email only, no code. */
export async function createResumeLink(
  deps: Pick<AuthDeps, "db" | "clock" | "config">,
  input: { email: string; intakeSessionId: string },
): Promise<{ token: string }> {
  const token = newToken();
  const now = deps.clock.now();
  await deps.db.insert(magicLinks).values({
    purpose: "resume",
    tokenHash: hmac(`link:${token}`),
    email: normaliseEmail(input.email),
    intakeSessionId: input.intakeSessionId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + deps.config.auth.host_invite_link_ttl_days * 24 * 3_600_000),
  });
  return { token };
}

export type RedeemResult =
  | { status: "ok"; hostId: string; purpose: "invite" | "resume"; intakeSessionId: string | null; prefill: Record<string, string> }
  | { status: "used"; email: string }
  | { status: "expired"; email: string }
  | { status: "invalid" };

/** Tapping the link proves the email; it works once. */
export async function redeemInviteLink(deps: Pick<AuthDeps, "db" | "clock" | "config">, input: { token: string }): Promise<RedeemResult> {
  const now = deps.clock.now();
  const [link] = await deps.db.select().from(magicLinks).where(eq(magicLinks.tokenHash, hmac(`link:${input.token}`)));
  if (!link) return { status: "invalid" };
  if (link.usedAt) return { status: "used", email: link.email };
  if (link.expiresAt <= now) return { status: "expired", email: link.email };

  const claimed = await deps.db
    .update(magicLinks)
    .set({ usedAt: now })
    .where(and(eq(magicLinks.id, link.id), isNull(magicLinks.usedAt)))
    .returning({ id: magicLinks.id });
  if (claimed.length === 0) return { status: "used", email: link.email };

  const hostId = await upsertVerifiedHost(deps.db, link.email, now, link.prefill.name);
  return { status: "ok", hostId, purpose: link.purpose, intakeSessionId: link.intakeSessionId, prefill: { ...link.prefill, email: link.email } };
}

/** Whose account a link is for, without using it up (null when there's no such link or account yet). */
export async function peekInviteHost(deps: Pick<AuthDeps, "db">, token: string): Promise<string | null> {
  const [link] = await deps.db.select({ email: magicLinks.email }).from(magicLinks).where(eq(magicLinks.tokenHash, hmac(`link:${token}`)));
  if (!link) return null;
  const [h] = await deps.db.select({ id: hosts.id }).from(hosts).where(eq(hosts.email, link.email));
  return h?.id ?? null;
}

// ---------- device sessions ----------

export async function createHostSession(deps: Pick<AuthDeps, "db" | "clock" | "config">, hostId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const now = deps.clock.now();
  const expiresAt = new Date(now.getTime() + deps.config.auth.host_session_days * 24 * 3_600_000);
  await deps.db.insert(hostSessions).values({ hostId, tokenHash: hmac(`session:${token}`), expiresAt, createdAt: now });
  return { token, expiresAt };
}

export async function hostFromSession(deps: Pick<AuthDeps, "db" | "clock">, token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const [s] = await deps.db
    .select({ hostId: hostSessions.hostId, expiresAt: hostSessions.expiresAt, revokedAt: hostSessions.revokedAt })
    .from(hostSessions)
    .where(eq(hostSessions.tokenHash, hmac(`session:${token}`)));
  if (!s || s.revokedAt || s.expiresAt <= deps.clock.now()) return null;
  return s.hostId;
}
