// Pro calendar (flow 11, founder 2026-12-14): a pro marks the days, or parts of days, they're busy; a
// connected Google Calendar adds its busy times. Parties are morning, afternoon or evening, so a part is
// the unit. Code decides who is free; nothing here reads event details, only busy times.
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { DAY_PARTS, vendorCalendar, type DayPart } from "@/db/schema";
import { localDate, localDateTime, shiftDate, type Clock } from "@/time";

export const PART_LABELS: Record<DayPart, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

export const isPart = (x: unknown): x is DayPart => typeof x === "string" && (DAY_PARTS as readonly string[]).includes(x);

/** Parts in the usual order, without repeats. */
export const sortParts = (parts: readonly string[]): DayPart[] => DAY_PARTS.filter((p) => parts.includes(p));

/** "Busy all day", "Busy in the morning", "Busy in the morning and evening". */
export function partsWords(parts: readonly DayPart[]): string {
  const p = sortParts(parts);
  if (p.length === DAY_PARTS.length) return "Busy all day";
  if (!p.length) return "Free";
  const names = p.map((x) => `the ${x}`);
  return `Busy in ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
}

/**
 * The parts of one local day that busy intervals cover for at least min_busy_minutes (Google's busy
 * times, in UTC). A two-hour dentist visit in the afternoon makes the afternoon busy; a 15-minute call doesn't.
 */
export function partsBusy(day: string, intervals: readonly { start: Date; end: Date }[], cfg: Config): DayPart[] {
  const tz = cfg.timezone;
  const min = cfg.pro_calendar.min_busy_minutes * 60_000;
  return DAY_PARTS.filter((part) => {
    const [from, to] = cfg.pro_calendar.day_parts[part];
    const a = localDateTime(day, from, tz).getTime();
    const b = localDateTime(day, to, tz).getTime();
    let covered = 0;
    for (const i of intervals) covered += Math.max(0, Math.min(b, i.end.getTime()) - Math.max(a, i.start.getTime()));
    return covered >= min;
  });
}

/** Busy intervals → busy parts per local day, for every day from `from` to `to` (inclusive). */
export function busyDays(intervals: readonly { start: Date; end: Date }[], from: string, to: string, cfg: Config): Map<string, DayPart[]> {
  const out = new Map<string, DayPart[]>();
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const parts = partsBusy(d, intervals, cfg);
    if (parts.length) out.set(d, parts);
  }
  return out;
}

/** Whether busy parts rule a pro out of a party at this time of day. No time of day: only a whole busy day does. */
export function blocks(parts: readonly string[], timeOfDay: string | null | undefined): boolean {
  if (!parts.length) return false;
  if (timeOfDay && isPart(timeOfDay)) return parts.includes(timeOfDay);
  return DAY_PARTS.every((p) => parts.includes(p));
}

/** A day a pro may mark: today or later, up to horizon_days ahead. */
export function checkDay(day: unknown, today: string, cfg: Config): { ok: true; value: string } | { ok: false; reason: string } {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return { ok: false, reason: "That date didn't come through. Please try again." };
  if (day < today) return { ok: false, reason: "That day has passed." };
  if (day > shiftDate(today, cfg.pro_calendar.horizon_days)) return { ok: false, reason: `You can mark days up to ${cfg.pro_calendar.horizon_days} days ahead.` };
  return { ok: true, value: day };
}

// ---------- the database ----------

export type CalendarDeps = { db: Database; clock: Clock; config: Config };

/** The pro's tap: busy parts for one day from the app ([] = free again). Google's own rows stay. */
export async function setBusy(deps: CalendarDeps, vendorId: string, day: unknown, parts: unknown): Promise<{ ok: true } | { ok: false; reason: string }> {
  const d = checkDay(day, localDate(deps.clock.now(), deps.config), deps.config);
  if (!d.ok) return d;
  if (!Array.isArray(parts) || !parts.every(isPart)) return { ok: false, reason: "Pick morning, afternoon, evening or all day." };
  const p = sortParts(parts);
  if (!p.length) {
    await deps.db.delete(vendorCalendar).where(and(eq(vendorCalendar.vendorId, vendorId), eq(vendorCalendar.day, d.value), eq(vendorCalendar.source, "app")));
    return { ok: true };
  }
  const now = deps.clock.now();
  await deps.db
    .insert(vendorCalendar)
    .values({ vendorId, day: d.value, source: "app", parts: p, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: [vendorCalendar.vendorId, vendorCalendar.day, vendorCalendar.source], set: { parts: p, updatedAt: now } });
  return { ok: true };
}

/** Google's busy days for a range, replacing what the last sync saw (a cancelled event frees the day). */
export async function replaceGoogleDays(db: Database, vendorId: string, from: string, to: string, days: Map<string, DayPart[]>, now: Date) {
  await db.transaction(async (tx) => {
    await tx.delete(vendorCalendar).where(and(eq(vendorCalendar.vendorId, vendorId), eq(vendorCalendar.source, "google"), gte(vendorCalendar.day, from), lte(vendorCalendar.day, to)));
    const rows = [...days].map(([day, parts]) => ({ vendorId, day, source: "google" as const, parts, createdAt: now, updatedAt: now }));
    if (rows.length) await tx.insert(vendorCalendar).values(rows);
  });
}

export type CalendarDay = { day: string; mine: DayPart[]; google: DayPart[] };

/** The pro's busy days in a range, from their own taps and from Google, kept apart so they can see which is which. */
export async function busyBetween(db: Database, vendorId: string, from: string, to: string): Promise<CalendarDay[]> {
  const rows = await db
    .select()
    .from(vendorCalendar)
    .where(and(eq(vendorCalendar.vendorId, vendorId), gte(vendorCalendar.day, from), lte(vendorCalendar.day, to)));
  const by = new Map<string, CalendarDay>();
  for (const r of rows) {
    const d = by.get(r.day) ?? { day: r.day, mine: [], google: [] };
    if (r.source === "google") d.google = sortParts(r.parts);
    else d.mine = sortParts([...d.mine, ...r.parts]);
    by.set(r.day, d);
  }
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Pros whose calendar rules them out of a party on this date and time of day (§1.4 rule 8). */
export async function calendarBusyVendorIds(db: Database, input: { date: string | null | undefined; timeOfDay?: string | null }, candidates?: readonly string[]): Promise<Set<string>> {
  if (!input.date) return new Set();
  const rows = await db
    .select({ vendorId: vendorCalendar.vendorId, parts: vendorCalendar.parts })
    .from(vendorCalendar)
    .where(and(eq(vendorCalendar.day, input.date), ...(candidates?.length ? [inArray(vendorCalendar.vendorId, [...candidates])] : [])));
  const all = new Map<string, string[]>();
  for (const r of rows) all.set(r.vendorId, [...(all.get(r.vendorId) ?? []), ...r.parts]);
  return new Set([...all].filter(([, parts]) => blocks(parts, input.timeOfDay)).map(([id]) => id));
}
