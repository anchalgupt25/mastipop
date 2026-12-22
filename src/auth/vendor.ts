// Vendor sign-in (flow 06 § Vendors, business-rules §7): a 6-digit code by SMS, email as the backup.
// Lockout, send limits per number/email (accepted sends only) and a looser one per IP, no account enumeration, 60-day device sessions,
// and a fresh code after 30+ days without use. Every number comes from config.auth.
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { EmailProviderError, type Senders } from "@/adapters";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { authDevices, opsFlags, vendorCodes, vendorLinks, vendors } from "@/db/schema";
import type { Clock } from "@/time";
import { hmac, newCode, newToken, sameHash } from "./crypto";
import { logSmsVerifier, SmsProviderError, type SmsVerifier } from "./verify";

export interface VendorAuthDeps {
  db: Database;
  clock: Clock;
  send: Senders;
  config: Config;
  /** Defaults to the log verifier (codes go to the messages table). */
  sms?: SmsVerifier;
}

export type CodeChannel = "sms" | "email";
const minutes = (n: number) => n * 60_000;
const days = (n: number) => n * 86_400_000;

/** +1 numbers and emails in one canonical form, or null if it isn't one. */
export function normaliseDestination(channel: CodeChannel, raw: string): string | null {
  const t = String(raw ?? "").trim();
  if (channel === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? t.toLowerCase() : null;
  const digits = t.replace(/\D/g, "");
  if (t.startsWith("+") && !t.startsWith("+1")) return /^\d{8,15}$/.test(digits) ? `+${digits}` : null;
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10 ? `+1${local}` : null;
}

/** "(408) ••• 0142": where the code went, without the full number. */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ••• ${d.slice(6)}` : "your phone";
}

async function lockedUntil(db: Database, destination: string, now: Date): Promise<Date | null> {
  const [row] = await db
    .select({ lockedUntil: vendorCodes.lockedUntil })
    .from(vendorCodes)
    .where(and(eq(vendorCodes.destination, destination), gt(vendorCodes.lockedUntil, now)))
    .orderBy(desc(vendorCodes.lockedUntil))
    .limit(1);
  return row?.lockedUntil ?? null;
}

export type VendorSendResult =
  | { status: "sent"; destination: string; /** Only in log mode, for the dev page and tests. */ logCode?: string }
  | { status: "invalid_destination" }
  /** Too many codes this hour; `minutes` is how long until the next one can go. */
  | { status: "rate_limited"; minutes: number }
  | { status: "locked"; minutes: number }
  /** The text or email provider refused or was down. The founder gets an ops flag with its reason. */
  | { status: "send_failed"; channel: CodeChannel; providerCode: number | null };

/**
 * A send the provider refused is kept (for the per-address count and the founder's records) but marked
 * so it never counts toward the number or email's hourly limit: its expiry is set to the moment it was
 * made, which a real code never has (expires_at = created_at + otp_ttl_minutes).
 */
const accepted = sql`${vendorCodes.expiresAt} > ${vendorCodes.createdAt}`;

/** Minutes until enough sends drop out of the last hour for one more, at least 1. */
function minutesUntilFree(times: Date[], max: number, now: Date): number {
  const sorted = [...times].sort((x, y) => x.getTime() - y.getTime());
  const freeAt = sorted[sorted.length - max].getTime() + minutes(60);
  return Math.max(1, Math.ceil((freeAt - now.getTime()) / 60_000));
}

/**
 * Sends a code. The answer is the same whether or not an account exists (no enumeration); verifying an
 * unknown number at sign-in simply starts a new profile with that number confirmed.
 *
 * Limits (business-rules §7): otp_max_sends_per_hour per number or email, counting only sends the
 * provider accepted, and the much looser otp_max_sends_per_hour_per_ip per network address, counting
 * every try. Earlier codes keep working until they expire.
 */
export async function sendVendorCode(
  deps: VendorAuthDeps,
  input: { channel: CodeChannel; to: string; ip: string; purpose: "signin" | "verify"; vendorId?: string },
): Promise<VendorSendResult> {
  const destination = normaliseDestination(input.channel, input.to);
  if (!destination) return { status: "invalid_destination" };
  const now = deps.clock.now();
  const a = deps.config.auth;

  const lock = await lockedUntil(deps.db, destination, now);
  if (lock) return { status: "locked", minutes: Math.ceil((lock.getTime() - now.getTime()) / 60_000) };

  const hourAgo = new Date(now.getTime() - minutes(60));
  const byDest = await deps.db
    .select({ at: vendorCodes.createdAt })
    .from(vendorCodes)
    .where(and(eq(vendorCodes.destination, destination), gt(vendorCodes.createdAt, hourAgo), accepted));
  const byIp = await deps.db
    .select({ at: vendorCodes.createdAt })
    .from(vendorCodes)
    .where(and(eq(vendorCodes.ip, input.ip), gt(vendorCodes.createdAt, hourAgo)));
  const waits: number[] = [];
  if (byDest.length >= a.otp_max_sends_per_hour) waits.push(minutesUntilFree(byDest.map((r) => r.at), a.otp_max_sends_per_hour, now));
  if (byIp.length >= a.otp_max_sends_per_hour_per_ip) waits.push(minutesUntilFree(byIp.map((r) => r.at), a.otp_max_sends_per_hour_per_ip, now));
  if (waits.length) return { status: "rate_limited", minutes: Math.max(...waits) };

  const sms = deps.sms ?? logSmsVerifier(deps.send);
  const providerHolds = input.channel === "sms" && sms.holdsCode;
  const code = providerHolds ? null : newCode(a.otp_digits);
  const [row] = await deps.db
    .insert(vendorCodes)
    .values({
      channel: input.channel,
      destination,
      purpose: input.purpose,
      vendorId: input.vendorId,
      codeHash: code ? hmac(`vendor:${destination}:${code}`) : null,
      ip: input.ip,
      createdAt: now,
      expiresAt: new Date(now.getTime() + minutes(a.otp_ttl_minutes)),
    })
    .returning({ id: vendorCodes.id });

  /** The provider refused: this code is dead, never counts per destination, and the founder hears. */
  const failed = async (kind: "sms_send_failed" | "email_send_failed", note: string, providerCode: number | null): Promise<VendorSendResult> => {
    await deps.db.update(vendorCodes).set({ invalidatedAt: now, expiresAt: now }).where(eq(vendorCodes.id, row.id));
    await deps.db.insert(opsFlags).values({ kind, entity: input.vendorId ? "vendor" : null, entityId: input.vendorId ?? null, note });
    return { status: "send_failed", channel: input.channel, providerCode };
  };

  if (input.channel === "sms") {
    try {
      await sms.send(destination, code);
    } catch (err) {
      const e = err instanceof SmsProviderError ? err : null;
      console.error("sms code send failed", e?.status, e?.code);
      return failed("sms_send_failed", e ? `Twilio ${e.status}${e.code ? ` code ${e.code}` : ""}: ${e.reason}` : "Twilio unreachable", e?.code ?? null);
    }
  } else {
    try {
      await deps.send.email({
        to: destination,
        template: "signin_code",
        subject: `Your MastiPop code: ${code}`,
        body: `${code} is your MastiPop code. It expires in ${a.otp_ttl_minutes} minutes. Don't share it.`,
      });
    } catch (err) {
      // Never the address or the code: only Resend's status.
      const status = err instanceof EmailProviderError ? err.status : null;
      console.error("email code send failed", status);
      return failed("email_send_failed", status ? `Resend ${status}` : "Resend unreachable", status);
    }
  }

  // Earlier codes still work until they expire (verifyVendorCode): emails can arrive out of order.
  return { status: "sent", destination, ...(code ? { logCode: code } : {}) };
}

export type VendorVerifyResult =
  | { status: "verified"; destination: string; vendorId: string | null }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "locked"; minutes: number };

/** Checks a code. On success returns the vendor that owns this verified number or email, if any. */
export async function verifyVendorCode(deps: VendorAuthDeps, input: { channel: CodeChannel; to: string; code: string }): Promise<VendorVerifyResult> {
  const destination = normaliseDestination(input.channel, input.to);
  if (!destination) return { status: "invalid" };
  const now = deps.clock.now();
  const a = deps.config.auth;

  const lock = await lockedUntil(deps.db, destination, now);
  if (lock) return { status: "locked", minutes: Math.ceil((lock.getTime() - now.getTime()) / 60_000) };

  // Every code sent in the last otp_ttl_minutes that hasn't been used works, not only the newest: emails
  // arrive late, so a pro who tapped Resend often types the code from the first email. Wrong tries count
  // across all of them, so more live codes never means more guesses.
  const live = await deps.db
    .select()
    .from(vendorCodes)
    .where(and(eq(vendorCodes.destination, destination), isNull(vendorCodes.consumedAt), isNull(vendorCodes.invalidatedAt), gt(vendorCodes.createdAt, new Date(now.getTime() - minutes(a.otp_ttl_minutes)))))
    .orderBy(desc(vendorCodes.createdAt));
  const fresh = live.filter((r) => r.expiresAt > now);
  if (!fresh.length) {
    const [last] = await deps.db
      .select({ id: vendorCodes.id })
      .from(vendorCodes)
      .where(and(eq(vendorCodes.destination, destination), isNull(vendorCodes.consumedAt), isNull(vendorCodes.invalidatedAt)))
      .limit(1);
    return last ? { status: "expired" } : { status: "invalid" };
  }
  const newest = fresh[0];
  const tries = fresh.reduce((n, r) => n + r.attempts, 0);

  const code = String(input.code ?? "").trim();
  let match: (typeof fresh)[number] | undefined;
  if (/^\d+$/.test(code)) {
    match = fresh.find((r) => r.codeHash && sameHash(r.codeHash, hmac(`vendor:${destination}:${code}`)));
    // Twilio Verify holds its own code (only the newest request is live there).
    if (!match && !newest.codeHash && (await (deps.sms ?? logSmsVerifier(deps.send)).check?.(destination, code))) match = newest;
  }
  if (!match) {
    if (tries + 1 >= a.otp_max_attempts) {
      await deps.db
        .update(vendorCodes)
        .set({ attempts: newest.attempts + 1, lockedUntil: new Date(now.getTime() + minutes(a.otp_lockout_minutes)) })
        .where(eq(vendorCodes.id, newest.id));
      await deps.db
        .update(vendorCodes)
        .set({ invalidatedAt: now })
        .where(and(eq(vendorCodes.destination, destination), isNull(vendorCodes.consumedAt), isNull(vendorCodes.invalidatedAt)));
      return { status: "locked", minutes: a.otp_lockout_minutes };
    }
    await deps.db.update(vendorCodes).set({ attempts: newest.attempts + 1 }).where(eq(vendorCodes.id, newest.id));
    return { status: "invalid" };
  }

  // Single use: only one request can consume it, and it ends every other code for this address.
  const claimed = await deps.db
    .update(vendorCodes)
    .set({ consumedAt: now })
    .where(and(eq(vendorCodes.id, match.id), isNull(vendorCodes.consumedAt), isNull(vendorCodes.invalidatedAt)))
    .returning({ id: vendorCodes.id });
  if (!claimed.length) return { status: "invalid" };
  await deps.db
    .update(vendorCodes)
    .set({ invalidatedAt: now })
    .where(and(eq(vendorCodes.destination, destination), isNull(vendorCodes.consumedAt), isNull(vendorCodes.invalidatedAt)));

  const [owner] = await deps.db
    .select({ id: vendors.id })
    .from(vendors)
    .where(
      input.channel === "sms"
        ? and(eq(vendors.phone, destination), sql`${vendors.phoneVerifiedAt} is not null`)
        : and(sql`lower(${vendors.email}) = ${destination}`, sql`${vendors.emailVerifiedAt} is not null`),
    );
  return { status: "verified", destination, vendorId: owner?.id ?? null };
}

/** Is this number or email already confirmed by a different vendor? */
export async function destinationTaken(db: Database, channel: CodeChannel, destination: string, vendorId: string): Promise<boolean> {
  const rows = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(channel === "sms" ? eq(vendors.phone, destination) : sql`lower(${vendors.email}) = ${destination}`);
  return rows.some((r) => r.id !== vendorId);
}

// ---------- early email (step 0e): sign-in and the one reminder link ----------

/** A draft that gave this email at step 0e, for signing in on another device: unsubmitted, with no
 *  confirmed email of its own, and only when no profile has this email confirmed. The code to the
 *  email proves it's theirs; the caller then confirms the email on the draft. */
export async function draftForEmail(db: Database, email: string): Promise<string | null> {
  const e = String(email ?? "").trim().toLowerCase();
  if (!e) return null;
  const [owner] = await db.select({ id: vendors.id }).from(vendors).where(sql`lower(${vendors.email}) = ${e}`);
  if (owner) return null;
  const [draft] = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(and(sql`lower(${vendors.contactEmail}) = ${e}`, isNull(vendors.email), isNull(vendors.submittedAt), isNull(vendors.removedAt)))
    .orderBy(desc(vendors.lastActiveAt))
    .limit(1);
  return draft?.id ?? null;
}

/** A single-use link back to this pro's draft (only its hash is kept). */
/** Where a quote link may land after signing the pro in: only one of their quote requests. */
export const QUOTE_PATH = /^\/pro\/quote\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function createVendorLink(
  deps: { db: Database; clock: Clock; config: Config },
  vendorId: string,
  opts?: { purpose: "quote"; redirectTo: string; expiresAt: Date },
): Promise<string> {
  if (opts && !QUOTE_PATH.test(opts.redirectTo)) throw new Error("bad quote link target");
  const token = newToken();
  const now = deps.clock.now();
  await deps.db.insert(vendorLinks).values({
    vendorId,
    purpose: opts?.purpose ?? "resume",
    redirectTo: opts?.redirectTo ?? null,
    tokenHash: hmac(`vendor-link:${token}`),
    createdAt: now,
    expiresAt: opts?.expiresAt ?? new Date(now.getTime() + deps.config.vendor_onboarding.resume_link_ttl_days * 86_400_000),
  });
  return token;
}

export type VendorLinkResult = { status: "ok"; vendorId: string; redirectTo: string | null } | { status: "invalid" } | { status: "used" | "expired"; redirectTo: string | null };

export async function redeemVendorLink(deps: { db: Database; clock: Clock }, token: string): Promise<VendorLinkResult> {
  const t = String(token ?? "");
  if (!/^[A-Za-z0-9_-]{16,200}$/.test(t)) return { status: "invalid" };
  const now = deps.clock.now();
  const [link] = await deps.db.select().from(vendorLinks).where(eq(vendorLinks.tokenHash, hmac(`vendor-link:${t}`)));
  if (!link) return { status: "invalid" };
  // A used or expired quote link still knows which request it was for, so sign-in can return there.
  const to = link.redirectTo && QUOTE_PATH.test(link.redirectTo) ? link.redirectTo : null;
  if (link.usedAt) return { status: "used", redirectTo: to };
  if (link.expiresAt <= now) return { status: "expired", redirectTo: to };
  const claimed = await deps.db
    .update(vendorLinks)
    .set({ usedAt: now })
    .where(and(eq(vendorLinks.id, link.id), isNull(vendorLinks.usedAt)))
    .returning({ id: vendorLinks.id });
  if (!claimed.length) return { status: "used", redirectTo: to };
  const [v] = await deps.db.select({ id: vendors.id }).from(vendors).where(and(eq(vendors.id, link.vendorId), isNull(vendors.removedAt)));
  return v ? { status: "ok", vendorId: v.id, redirectTo: to } : { status: "invalid" };
}

// ---------- device sessions (auth_devices) ----------

export async function createVendorSession(deps: Pick<VendorAuthDeps, "db" | "clock" | "config">, vendorId: string, fingerprint?: string) {
  const token = newToken();
  const now = deps.clock.now();
  const expiresAt = new Date(now.getTime() + days(deps.config.auth.vendor_session_days));
  await deps.db.insert(authDevices).values({
    userKind: "vendor",
    userId: vendorId,
    tokenHash: hmac(`vendor-session:${token}`),
    deviceFingerprint: fingerprint?.slice(0, 200),
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
  });
  return { token, expiresAt };
}

/**
 * The signed-in vendor for this cookie, or null. A session unused for longer than
 * reverify_after_inactive_days needs a fresh code (business-rules §7).
 */
export async function vendorFromSession(deps: Pick<VendorAuthDeps, "db" | "clock" | "config">, token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const now = deps.clock.now();
  const [s] = await deps.db.select().from(authDevices).where(and(eq(authDevices.tokenHash, hmac(`vendor-session:${token}`)), eq(authDevices.userKind, "vendor")));
  if (!s || s.revokedAt || s.expiresAt <= now) return null;
  if (now.getTime() - s.lastSeenAt.getTime() > days(deps.config.auth.reverify_after_inactive_days)) {
    await deps.db.update(authDevices).set({ revokedAt: now }).where(eq(authDevices.id, s.id));
    return null;
  }
  if (now.getTime() - s.lastSeenAt.getTime() > minutes(60)) await deps.db.update(authDevices).set({ lastSeenAt: now }).where(eq(authDevices.id, s.id));
  return s.userId;
}

export async function endVendorSession(deps: Pick<VendorAuthDeps, "db" | "clock">, token: string | undefined) {
  if (!token) return;
  await deps.db.update(authDevices).set({ revokedAt: deps.clock.now() }).where(eq(authDevices.tokenHash, hmac(`vendor-session:${token}`)));
}

/** The vendor's own sign-in contacts, for prefilling "Welcome back" on a known device. */
export async function knownContact(db: Database, vendorId: string): Promise<string | null> {
  const [v] = await db.select({ phone: vendors.phone, email: vendors.email }).from(vendors).where(eq(vendors.id, vendorId));
  return v?.phone ?? v?.email ?? null;
}
