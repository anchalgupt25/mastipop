"use server";
// Server actions for My calendar and My jobs (flow 11). The pro is always the one in the session
// cookie, never an id from the browser; every input is checked here.
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { vendorFromSession } from "@/auth/vendor";
import { config } from "@/config";
import { vendorCalendarLinks } from "@/db/schema";
import { serverDb } from "@/server/db";
import { googleDeps, realFetch, siteOrigin } from "@/server/pro-calendar";
import { localDate, shiftMonths, systemClock, friendlyLocal } from "@/time";
import { busyBetween, setBusy, type CalendarDay } from "@/vendor/calendar";
import { disconnectGoogle, googleSetup, syncGoogle } from "@/vendor/google-calendar";
import { hasFeed, myJobs, newFeedToken, stopFeed, type MyJob } from "@/vendor/my-jobs";

const db = () => serverDb();
const deps = () => ({ db: db(), clock: systemClock, config });

async function currentVendor(): Promise<string | null> {
  const token = (await cookies()).get("mp_vendor")?.value;
  return vendorFromSession(deps(), token);
}

export interface CalendarPage {
  signedIn: boolean;
  today: string;
  until: string;
  days: CalendarDay[];
  jobs: { date: string; status: string; what: string | null; timeOfDay: string | null }[];
  google: { available: boolean; connected: boolean; syncedText: string | null; problem: boolean };
  feed: { on: boolean };
}

export async function calendarPage(): Promise<CalendarPage> {
  const today = localDate(new Date(), config);
  const until = shiftMonths(today, config.pro_calendar.months_shown);
  const id = await currentVendor();
  const off = { available: false, connected: false, syncedText: null, problem: false };
  if (!id) return { signedIn: false, today, until, days: [], jobs: [], google: off, feed: { on: false } };
  const origin = siteOrigin(await headers());
  const [link] = await db().select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, id));
  const { coming } = await myJobs(db(), id, today);
  return {
    signedIn: true,
    today,
    until,
    days: await busyBetween(db(), id, today, until),
    jobs: coming.filter((j) => j.date && j.holdsDate).map((j) => ({ date: j.date!, status: j.status, what: j.what, timeOfDay: j.timeOfDay })),
    google: {
      available: !!googleSetup(process.env, origin),
      connected: !!link,
      syncedText: link?.lastSyncedAt ? friendlyLocal(link.lastSyncedAt, config) : null,
      problem: !!link?.lastError,
    },
    feed: { on: await hasFeed(db(), id) },
  };
}

/** Busy parts for one day from the pro's tap ([] = free). */
export async function setBusyAction(day: string, parts: string[]): Promise<{ ok: true; page: CalendarPage } | { ok: false; reason: string }> {
  const id = await currentVendor();
  if (!id) return { ok: false, reason: "Please sign in again." };
  const r = await setBusy(deps(), id, day, parts);
  return r.ok ? { ok: true, page: await calendarPage() } : r;
}

/** Read Google again now. */
export async function syncGoogleAction(): Promise<{ ok: boolean; message: string; page: CalendarPage }> {
  const id = await currentVendor();
  const g = googleDeps(db(), siteOrigin(await headers()));
  if (!id || !g) return { ok: false, message: "Please sign in again.", page: await calendarPage() };
  const r = await syncGoogle(g, id);
  return { ok: r.ok, message: r.ok ? "Up to date with Google Calendar." : r.reason, page: await calendarPage() };
}

export async function disconnectGoogleAction(): Promise<{ ok: boolean; message: string; page: CalendarPage }> {
  const id = await currentVendor();
  if (!id) return { ok: false, message: "Please sign in again.", page: await calendarPage() };
  const origin = siteOrigin(await headers());
  await disconnectGoogle({ ...deps(), google: googleSetup(process.env, origin), fetch: realFetch }, id);
  return { ok: true, message: "Google Calendar is disconnected. MastiPop no longer reads it.", page: await calendarPage() };
}

/** A new private feed link (the old one stops). Shown once; only its hash is kept. */
export async function newFeedAction(): Promise<{ url: string | null; page: CalendarPage }> {
  const id = await currentVendor();
  if (!id) return { url: null, page: await calendarPage() };
  const token = await newFeedToken(db(), id);
  return { url: `${siteOrigin(await headers())}/pro/calendar/feed/${token}.ics`, page: await calendarPage() };
}

export async function stopFeedAction(): Promise<{ page: CalendarPage }> {
  const id = await currentVendor();
  if (id) await stopFeed(db(), id);
  return { page: await calendarPage() };
}

export async function jobsPage(): Promise<{ signedIn: boolean; coming: MyJob[]; past: MyJob[] }> {
  const id = await currentVendor();
  if (!id) return { signedIn: false, coming: [], past: [] };
  return { signedIn: true, ...(await myJobs(db(), id, localDate(new Date(), config))) };
}

