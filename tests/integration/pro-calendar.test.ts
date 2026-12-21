// Pro calendar (flow 11): busy days from the pro and from Google keep MastiPop from asking them about
// those parties; My jobs shows only what a pro may see; the feed link works until it's replaced.
import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { config } from "@/config";
import { bookings, hosts, jobs, scheduledJobs, vendorCalendar, vendorCalendarLinks, vendors } from "@/db/schema";
import { busyVendorIds } from "@/package/store";
import { runDueJobs } from "@/server/jobs";
import { FakeClock } from "@/time";
import { busyBetween, calendarBusyVendorIds, setBusy } from "@/vendor/calendar";
import { CALENDAR_SYNC_JOB, connectGoogle, decryptToken, disconnectGoogle, googleSetup, syncGoogle, type Fetch } from "@/vendor/google-calendar";
import { jobsFeed, myJobs, newFeedToken, stopFeed, vendorForFeed } from "@/vendor/my-jobs";
import { testDb } from "./db";

const { db, close } = testDb();
const keyB64 = randomBytes(32).toString("base64");
const env = { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "secret", CALENDAR_TOKEN_KEY: keyB64 };
const saved = { ...process.env };
Object.assign(process.env, env);
afterAll(async () => {
  for (const k of Object.keys(env)) if (saved[k] === undefined) delete process.env[k];
  await close();
});

const clock = new FakeClock(new Date("2027-01-05T18:00:00Z")); // Tue Jan 5, 10am in LA
const deps = () => ({ db, clock, config });
const google = googleSetup(env, "https://mastipop.com")!;

let n = 0;
async function pro() {
  const tag = `${Date.now()}${n++}`;
  const [v] = await db.insert(vendors).values({ contactName: "Asha K", displayName: "Asha", city: "Fremont", categories: ["activities"], phone: `+1558${tag.slice(-7)}`, onboardingState: "ACTIVE" }).returning({ id: vendors.id });
  return v.id;
}

/** A fake Google: hands out tokens and answers freeBusy with the busy list given. */
function fakeGoogle(opts: { busy?: { start: string; end: string }[]; scope?: string; refreshError?: string } = {}) {
  const calls: { url: string; body?: string }[] = [];
  const f: Fetch = async (url, init) => {
    calls.push({ url, body: init?.body });
    const ok = (json: unknown) => ({ ok: true, status: 200, json: async () => json });
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const p = new URLSearchParams(init?.body ?? "");
      if (p.get("grant_type") === "authorization_code") return ok({ access_token: "at1", refresh_token: "rt-secret-1", scope: opts.scope ?? "https://www.googleapis.com/auth/calendar.freebusy" });
      if (opts.refreshError) return { ok: false, status: 400, json: async () => ({ error: opts.refreshError }) };
      return ok({ access_token: "at2" });
    }
    if (url.startsWith("https://www.googleapis.com/calendar/v3/freeBusy")) return ok({ calendars: { primary: { busy: opts.busy ?? [] } } });
    if (url.startsWith("https://oauth2.googleapis.com/revoke")) return ok({});
    throw new Error(`unexpected ${url}`);
  };
  return { f, calls };
}

async function party(vendorId: string, date: string, timeOfDay: "morning" | "afternoon" | "evening" | null, state: string, extra: Partial<typeof jobs.$inferInsert> = {}) {
  const [h] = await db.insert(hosts).values({ email: `cal-${Math.random().toString(36).slice(2)}@example.com` }).returning({ id: hosts.id });
  const [b] = await db.insert(bookings).values({ hostId: h.id, zip: "94538", partyDate: date, timeOfDay, occasion: "birthday", kids: 15, theme: "Space", budgetCents: 150000 }).returning({ id: bookings.id });
  const [j] = await db.insert(jobs).values({ bookingId: b.id, category: "activities", vendorId, name: "Slime party", hostLineCents: 30000, vendorOfferCents: 30000, state, ...extra }).returning({ id: jobs.id });
  return { bookingId: b.id, jobId: j.id };
}

describe("the pro's own busy days", () => {
  it("marks parts of a day, changes them, frees the day; past days and bad parts refused", async () => {
    const v = await pro();
    expect(await setBusy(deps(), v, "2027-01-09", ["evening", "morning"])).toEqual({ ok: true });
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([{ day: "2027-01-09", mine: ["morning", "evening"], google: [] }]);
    await setBusy(deps(), v, "2027-01-09", ["afternoon"]);
    expect((await busyBetween(db, v, "2027-01-05", "2027-02-05"))[0].mine).toEqual(["afternoon"]);
    await setBusy(deps(), v, "2027-01-09", []);
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([]);
    expect(await setBusy(deps(), v, "2027-01-04", ["morning"])).toEqual({ ok: false, reason: "That day has passed." });
    expect((await setBusy(deps(), v, "2027-01-09", ["noon"])).ok).toBe(false);
    expect((await setBusy(deps(), v, "2027-01-09", "morning")).ok).toBe(false);
  });

  it("a busy part keeps the package builder from picking them for a party then (§1.4 rule 8)", async () => {
    const v = await pro();
    await setBusy(deps(), v, "2027-01-16", ["afternoon"]);
    expect((await busyVendorIds(db, { date: "2027-01-16", timeOfDay: "afternoon" })).has(v)).toBe(true);
    expect((await busyVendorIds(db, { date: "2027-01-16", timeOfDay: "morning" })).has(v)).toBe(false);
    expect((await busyVendorIds(db, { date: "2027-01-16", timeOfDay: null })).has(v)).toBe(false);
    await setBusy(deps(), v, "2027-01-16", ["morning", "afternoon", "evening"]);
    expect((await busyVendorIds(db, { date: "2027-01-16", timeOfDay: null })).has(v)).toBe(true);
    expect((await calendarBusyVendorIds(db, { date: "2027-01-17", timeOfDay: "afternoon" }, [v])).has(v)).toBe(false);
  });
});

describe("Google Calendar", () => {
  it("connect: keeps only an encrypted refresh token, reads busy times into busy parts, never event details", async () => {
    const v = await pro();
    const g = fakeGoogle({ busy: [{ start: "2027-01-09T21:00:00Z", end: "2027-01-09T23:30:00Z" }, { start: "2027-01-10T17:00:00Z", end: "2027-01-10T17:10:00Z" }] });
    expect(await connectGoogle({ ...deps(), google, fetch: g.f }, v, "code-1")).toEqual({ ok: true });
    const [link] = await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v));
    expect(link.refreshTokenEnc).not.toContain("rt-secret-1");
    expect(decryptToken(google.tokenKey, link.refreshTokenEnc)).toBe("rt-secret-1");
    expect(link.lastSyncedAt).toEqual(clock.now());
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([{ day: "2027-01-09", mine: [], google: ["afternoon"] }]);
    const fb = g.calls.find((c) => c.url.includes("freeBusy"))!;
    expect(JSON.parse(fb.body!)).toMatchObject({ timeMin: "2027-01-05T08:00:00.000Z", items: [{ id: "primary" }] });
    expect((await busyVendorIds(db, { date: "2027-01-09", timeOfDay: "afternoon" })).has(v)).toBe(true);
  });

  it("refused when Google didn't grant busy times", async () => {
    const v = await pro();
    const r = await connectGoogle({ ...deps(), google, fetch: fakeGoogle({ scope: "openid" }).f }, v, "c");
    expect(r.ok).toBe(false);
    expect(await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v))).toEqual([]);
  });

  it("the next read replaces Google's days (a cancelled event frees the day) and leaves the pro's own marks", async () => {
    const v = await pro();
    await connectGoogle({ ...deps(), google, fetch: fakeGoogle({ busy: [{ start: "2027-01-09T16:00:00Z", end: "2027-01-09T20:00:00Z" }] }).f }, v, "c");
    await setBusy(deps(), v, "2027-01-12", ["evening"]);
    expect(await syncGoogle({ ...deps(), google, fetch: fakeGoogle({ busy: [] }).f }, v)).toEqual({ ok: true, days: 0 });
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([{ day: "2027-01-12", mine: ["evening"], google: [] }]);
  });

  it("access removed in Google: the link and Google's days go; other errors are kept for the screen", async () => {
    const v = await pro();
    await connectGoogle({ ...deps(), google, fetch: fakeGoogle({ busy: [{ start: "2027-01-09T16:00:00Z", end: "2027-01-09T20:00:00Z" }] }).f }, v, "c");
    const flaky = await syncGoogle({ ...deps(), google, fetch: fakeGoogle({ refreshError: "temporarily_unavailable" }).f }, v);
    expect(flaky.ok).toBe(false);
    expect((await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v)))[0].lastError).toMatch(/Google token/);
    expect((await busyBetween(db, v, "2027-01-05", "2027-02-05")).length).toBe(1);
    const revoked = await syncGoogle({ ...deps(), google, fetch: fakeGoogle({ refreshError: "invalid_grant" }).f }, v);
    expect(revoked).toMatchObject({ ok: false, reason: expect.stringMatching(/disconnected/) });
    expect(await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v))).toEqual([]);
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([]);
  });

  it("Disconnect tells Google to forget the access and removes the token and Google's days", async () => {
    const v = await pro();
    await connectGoogle({ ...deps(), google, fetch: fakeGoogle({ busy: [{ start: "2027-01-09T16:00:00Z", end: "2027-01-09T20:00:00Z" }] }).f }, v, "c");
    await setBusy(deps(), v, "2027-01-12", ["evening"]);
    const g = fakeGoogle();
    await disconnectGoogle({ ...deps(), google, fetch: g.f }, v);
    expect(g.calls.some((c) => c.url.startsWith("https://oauth2.googleapis.com/revoke?token=rt-secret-1"))).toBe(true);
    expect(await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v))).toEqual([]);
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([{ day: "2027-01-12", mine: ["evening"], google: [] }]);
  });

  it("the daily timer reads Google again and books the next read; a disconnected pro's timer just ends", async () => {
    const v = await pro();
    await connectGoogle({ ...deps(), google, fetch: fakeGoogle().f }, v, "c");
    await db.insert(scheduledJobs).values({ kind: CALENDAR_SYNC_JOB, entity: "vendor", entityId: v, runAt: clock.now() });
    const g = fakeGoogle({ busy: [{ start: "2027-01-20T04:00:00Z", end: "2027-01-20T06:00:00Z" }] });
    await runDueJobs({ db, clock, config, send: {} as never, fetch: g.f });
    expect((await busyBetween(db, v, "2027-01-05", "2027-02-05")).map((d) => [d.day, d.google])).toEqual([["2027-01-19", ["evening"]]]);
    const next = await db.select().from(scheduledJobs).where(and(eq(scheduledJobs.kind, CALENDAR_SYNC_JOB), eq(scheduledJobs.entityId, v), eq(scheduledJobs.state, "pending")));
    expect(next.map((x) => x.runAt.getTime())).toEqual([clock.now().getTime() + config.pro_calendar.sync_every_hours * 3_600_000]);
  });

  it("a removed pro's timer disconnects Google instead of reading it", async () => {
    const v = await pro();
    await connectGoogle({ ...deps(), google, fetch: fakeGoogle({ busy: [{ start: "2027-01-09T16:00:00Z", end: "2027-01-09T20:00:00Z" }] }).f }, v, "c");
    await db.update(vendors).set({ removedAt: new Date() }).where(eq(vendors.id, v));
    await db.insert(scheduledJobs).values({ kind: CALENDAR_SYNC_JOB, entity: "vendor", entityId: v, runAt: clock.now() });
    const g = fakeGoogle();
    await runDueJobs({ db, clock, config, send: {} as never, fetch: g.f });
    expect(g.calls.some((c) => c.url.includes("freeBusy"))).toBe(false);
    expect(g.calls.some((c) => c.url.includes("/revoke"))).toBe(true);
    expect(await db.select().from(vendorCalendarLinks).where(eq(vendorCalendarLinks.vendorId, v))).toEqual([]);
    expect(await busyBetween(db, v, "2027-01-05", "2027-02-05")).toEqual([]);
  });
});

describe("My jobs and the feed", () => {
  it("shows the pro's own jobs with status, city and pay; never the family's budget or contact; others' jobs not at all", async () => {
    const v = await pro();
    const other = await pro();
    await party(v, "2027-01-16", "afternoon", "BOOKED");
    await party(v, "2027-01-23", null, "SOURCING");
    await party(v, "2026-12-20", "morning", "DONE", { paidDirect: true });
    await party(v, "2027-02-06", "evening", "CANCELLED");
    await party(other, "2027-01-16", "morning", "BOOKED");
    const { coming, past } = await myJobs(db, v, "2027-01-05");
    expect(coming.map((j) => [j.date, j.status, j.city, j.payCents])).toEqual([
      ["2027-01-16", "Booked", "Fremont", 30000],
      ["2027-01-23", "Asked", "Fremont", 30000],
    ]);
    expect(past.map((j) => j.status)).toEqual(["Cancelled", "Done"]);
    expect(past[1].detail).toBe("Done. The family pays you directly.");
    const shown = JSON.stringify({ coming, past });
    expect(shown).not.toMatch(/budget|150000|example\.com|hostLine/i);
  });

  it("the feed link: works, a new link ends the old one, Stop ends it; removed pros get nothing", async () => {
    const v = await pro();
    await party(v, "2027-01-16", "afternoon", "BOOKED");
    const t1 = await newFeedToken(db, v);
    expect(await vendorForFeed(db, t1)).toBe(v);
    const [row] = await db.select({ h: vendors.calendarFeedHash }).from(vendors).where(eq(vendors.id, v));
    expect(row.h).not.toContain(t1);
    const t2 = await newFeedToken(db, v);
    expect(await vendorForFeed(db, t1)).toBeNull();
    expect(await vendorForFeed(db, t2)).toBe(v);
    const ics = jobsFeed((await myJobs(db, v, "2027-01-05")).coming, config, "https://mastipop.com", clock.now());
    expect(ics).toContain("SUMMARY:MastiPop birthday\\, Slime party");
    expect(ics).not.toMatch(/example\.com|150000/);
    await db.update(vendors).set({ removedAt: new Date() }).where(eq(vendors.id, v));
    expect(await vendorForFeed(db, t2)).toBeNull();
    await db.update(vendors).set({ removedAt: null }).where(eq(vendors.id, v));
    await stopFeed(db, v);
    expect(await vendorForFeed(db, t2)).toBeNull();
    expect(await vendorForFeed(db, "../../etc")).toBeNull();
  });
});

it("keeps rows tidy: Google's days are per pro", async () => {
  const a = await pro();
  const b = await pro();
  await setBusy(deps(), a, "2027-01-09", ["morning"]);
  expect(await db.select().from(vendorCalendar).where(eq(vendorCalendar.vendorId, b))).toEqual([]);
});
