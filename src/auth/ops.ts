// Founder-only sign-in for /ops (flow 09): an allow-list of emails (OPS_EMAILS, never in git), and a
// fresh email code on each new device. Codes, lockout and send limits are the host email-code rules
// (business-rules §7). Someone not on the list sees the same "check your email" screen, and no code
// is sent, so the page never says which emails are allowed.
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "@/db";
import { hostSessions, hosts } from "@/db/schema";
import type { Config } from "@/config";
import type { Clock } from "@/time";
import { hmac, newToken } from "./crypto";

export function opsEmails(env: Record<string, string | undefined> = process.env): string[] {
  return (env.OPS_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

export function isOpsEmail(email: string, env: Record<string, string | undefined> = process.env): boolean {
  return opsEmails(env).includes(email.trim().toLowerCase());
}

const tokenHash = (token: string) => hmac(`ops:${token}`);

export async function createOpsSession(deps: { db: Database; clock: Clock; config: Config }, hostId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const now = deps.clock.now();
  const expiresAt = new Date(now.getTime() + deps.config.auth.ops_session_hours * 3_600_000);
  await deps.db.insert(hostSessions).values({ hostId, tokenHash: tokenHash(token), expiresAt, createdAt: now });
  return { token, expiresAt };
}

/** The signed-in founder's email, or null. The allow-list is checked on every request, so removing an email ends access at once. */
export async function opsUser(deps: { db: Database; clock: Clock }, token: string | undefined, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  if (!token) return null;
  const [s] = await deps.db
    .select({ email: hosts.email, expiresAt: hostSessions.expiresAt })
    .from(hostSessions)
    .innerJoin(hosts, eq(hosts.id, hostSessions.hostId))
    .where(and(eq(hostSessions.tokenHash, tokenHash(token)), isNull(hostSessions.revokedAt)));
  if (!s?.email || s.expiresAt <= deps.clock.now()) return null;
  return isOpsEmail(s.email, env) ? s.email.toLowerCase() : null;
}

export async function endOpsSession(deps: { db: Database; clock: Clock }, token: string | undefined) {
  if (!token) return;
  await deps.db.update(hostSessions).set({ revokedAt: deps.clock.now() }).where(eq(hostSessions.tokenHash, tokenHash(token)));
}

/** Who hears about reviews and pro changes: OPS_ALERT_EMAILS, else the /ops allow-list. Never in git. */
export function opsAlertEmails(env: Record<string, string | undefined> = process.env): string[] {
  const list = (env.OPS_ALERT_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
  return list.length ? list : opsEmails(env);
}
