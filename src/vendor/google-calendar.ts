// Connect Google Calendar (flow 11, founder 2026-12-14): one tap, Google's own consent screen, and MastiPop
// reads only busy times (scope calendar.freebusy: never event titles, places or guests). The refresh
// token is stored encrypted; busy times become busy parts of days; a timer reads it again every day.
// Every call to Google goes through `fetch` passed in, so tests never reach Google.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { vendorCalendar, vendorCalendarLinks, vendors } from "@/db/schema";
import { scheduleJob } from "@/jobs";
import { localDate, localDateTime, shiftDate } from "@/time";
import { busyDays, replaceGoogleDays, type CalendarDeps } from "./calendar";

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
export const CALENDAR_SYNC_JOB = "calendar_sync";

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface GoogleSetup {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** 32 bytes, from CALENDAR_TOKEN_KEY (base64). */
  tokenKey: Buffer;
}

/** Google set up for this build, or null (then the screen says it isn't on yet). Keys never in git. */
export function googleSetup(env: Record<string, string | undefined> = process.env, siteUrl: string): GoogleSetup | null {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, CALENDAR_TOKEN_KEY: key } = env;
  if (!clientId || !clientSecret || !key) return null;
  const tokenKey = Buffer.from(key, "base64");
  if (tokenKey.length !== 32) throw new Error("CALENDAR_TOKEN_KEY must be 32 random bytes in base64 (openssl rand -base64 32)");
  return { clientId, clientSecret, tokenKey, redirectUri: `${siteUrl.replace(/\/$/, "")}/pro/calendar/google/callback` };
}

/** Google's consent screen. `state` ties the answer to this pro's browser (checked on return). */
export function authUrl(g: GoogleSetup, state: string): string {
  const q = new URLSearchParams({
    client_id: g.clientId,
    redirect_uri: g.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

// ---------- the token, encrypted at rest ----------

export function encryptToken(key: Buffer, token: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decryptToken(key: Buffer, sealed: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("unknown token format");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

// ---------- Google's API ----------

class GoogleError extends Error {
  constructor(
    message: string,
    readonly revoked = false,
  ) {
    super(message);
  }
}

async function tokenCall(g: GoogleSetup, fetchFn: Fetch, params: Record<string, string>) {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, ...params }).toString(),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; scope?: string; error?: string };
  if (!res.ok || json.error) throw new GoogleError(`Google token ${res.status} ${json.error ?? ""}`.trim(), json.error === "invalid_grant");
  return json;
}

async function busyTimes(access: string, from: Date, to: Date, fetchFn: Fetch): Promise<{ start: Date; end: Date }[]> {
  const res = await fetchFn("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] }),
  });
  const json = (await res.json()) as { calendars?: { primary?: { busy?: { start: string; end: string }[]; errors?: unknown[] } } };
  if (!res.ok) throw new GoogleError(`Google freeBusy ${res.status}`, res.status === 401);
  const cal = json.calendars?.primary;
  if (!cal || cal.errors?.length) throw new GoogleError("Google freeBusy: calendar not readable");
  return (cal.busy ?? []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) })).filter((b) => b.end > b.start);
}

// ---------- connect, read, disconnect ----------

export type GoogleDeps = CalendarDeps & { google: GoogleSetup; fetch: Fetch };

/** Back from Google's consent screen with a code: keep the refresh token (encrypted), read busy times now, read again daily. */
export async function connectGoogle(deps: GoogleDeps, vendorId: string, code: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  let refresh: string | undefined;
  try {
    const t = await tokenCall(deps.google, deps.fetch, { code, grant_type: "authorization_code", redirect_uri: deps.google.redirectUri });
    if (t.scope && !t.scope.split(" ").includes(GOOGLE_SCOPE)) return { ok: false, reason: "Google didn't share your busy times. Please try again and tick the box to allow it." };
    refresh = t.refresh_token;
  } catch {
    return { ok: false, reason: "Google didn't connect. Please try again." };
  }
  if (!refresh) return { ok: false, reason: "Google didn't connect. Please try again." };
  const now = deps.clock.now();
  const sealed = encryptToken(deps.google.tokenKey, refresh);
  await deps.db
    .insert(vendorCalendarLinks)
    .values({ vendorId, refreshTokenEnc: sealed, connectedAt: now, lastError: null })
    .onConflictDoUpdate({ target: vendorCalendarLinks.vendorId, set: { refreshTokenEnc: sealed, connectedAt: now, lastError: null } });
  await syncGoogle(deps, vendorId);
  return { ok: true };
}

/**
 * Reads busy times from today to horizon_days ahead and replaces the Google days. If Google says the
 * access was removed, the link goes and so do its busy days; other errors are kept for the screen.
 */
export async function syncGoogle(deps: GoogleDeps, vendorId: string): Promise<{ ok: true; days: number } | { ok: false; reason: string }> {
  const [link] = await deps.db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, vendorId));
  if (!link) return { ok: false, reason: "Google Calendar isn't connected." };
  const now = deps.clock.now();
  const cfg = deps.config;
  const from = localDate(now, cfg);
  const to = shiftDate(from, cfg.pro_calendar.horizon_days);
  try {
    const { access_token } = await tokenCall(deps.google, deps.fetch, { refresh_token: decryptToken(deps.google.tokenKey, link.refreshTokenEnc), grant_type: "refresh_token" });
    const busy = await busyTimes(access_token!, localDateTime(from, "00:00", cfg.timezone), localDateTime(shiftDate(to, 1), "00:00", cfg.timezone), deps.fetch);
    const days = busyDays(busy, from, to, cfg);
    await replaceGoogleDays(deps.db, vendorId, from, to, days, now);
    await deps.db.update(vendorCalendarLinks).set({ lastSyncedAt: now, lastError: null }).where(eq(vendorCalendarLinks.vendorId, vendorId));
    return { ok: true, days: days.size };
  } catch (err) {
    if (err instanceof GoogleError && err.revoked) {
      await dropLink(deps, vendorId);
      return { ok: false, reason: "Google Calendar was disconnected from your Google account. Connect it again to keep it in step." };
    }
    await deps.db.update(vendorCalendarLinks).set({ lastError: String((err as Error).message).slice(0, 200) }).where(eq(vendorCalendarLinks.vendorId, vendorId));
    return { ok: false, reason: "Google Calendar didn't answer just now. We'll try again later." };
  }
}

async function dropLink(deps: CalendarDeps, vendorId: string) {
  await deps.db.delete(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, vendorId));
  await deps.db.delete(vendorCalendar).where(and(eq(vendorCalendar.vendorId, vendorId), eq(vendorCalendar.source, "google")));
}

/** The pro's Disconnect: Google is told to forget the access (best effort), the token and Google's busy days go. */
export async function disconnectGoogle(deps: CalendarDeps & { google: GoogleSetup | null; fetch: Fetch }, vendorId: string): Promise<{ ok: true }> {
  const [link] = await deps.db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, vendorId));
  if (link && deps.google) {
    try {
      const token = decryptToken(deps.google.tokenKey, link.refreshTokenEnc);
      await deps.fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" } });
    } catch {
      // Removing it here still stops MastiPop reading it; Google drops unused access on its own.
    }
  }
  await dropLink(deps, vendorId);
  return { ok: true };
}

/** Daily read for one pro; the timer puts itself back for the next day while the link is there. */
export async function runCalendarSync(deps: GoogleDeps, vendorId: string) {
  const [link] = await deps.db
    .select({ id: vendorCalendarLinks.vendorId, removedAt: vendors.removedAt })
    .from(vendorCalendarLinks)
    .innerJoin(vendors, eq(vendors.id, vendorCalendarLinks.vendorId))
    .where(eq(vendorCalendarLinks.vendorId, vendorId));
  if (!link) return;
  // A removed pro: stop reading their calendar and let Google forget the access.
  if (link.removedAt) return void (await disconnectGoogle(deps, vendorId));
  await syncGoogle(deps, vendorId);
  await scheduleNextSync(deps, vendorId);
}

export async function scheduleNextSync(deps: CalendarDeps, vendorId: string) {
  const runAt = new Date(deps.clock.now().getTime() + deps.config.pro_calendar.sync_every_hours * 3_600_000);
  await scheduleJob(deps.db, { kind: CALENDAR_SYNC_JOB, entity: "vendor", entityId: vendorId, runAt });
}
