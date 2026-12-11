// Times are stored as UTC instants and shown in the business timezone
// (America/Los_Angeles, from config). Never use the server's local time.
import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, format } from "date-fns";
import { config as defaultConfig, type Config } from "@/config";

const TZ = defaultConfig.timezone;

/** UTC instant for a wall-clock date and time in the business timezone. */
export function localDateTime(date: string, time: string, tz: string = TZ): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, 0, tz).getTime());
}

/** "YYYY-MM-DD HH:mm" in the business timezone. */
export function formatLocal(at: Date, cfg: Config = defaultConfig): string {
  return format(new TZDate(at.getTime(), cfg.timezone), "yyyy-MM-dd HH:mm");
}

/** "Sat, Jan 6, 6:00 pm" in the business timezone, for people to read. */
export function friendlyLocal(at: Date, cfg: Config = defaultConfig): string {
  return format(new TZDate(at.getTime(), cfg.timezone), "EEE, MMM d, h:mm a").replace("AM", "am").replace("PM", "pm");
}

/** "Sat, Feb 20" for a YYYY-MM-DD date. */
export function friendlyDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return format(new Date(y, m - 1, d), "EEE, MMM d");
}

/** "YYYY-MM-DD" of an instant in the business timezone. */
export function localDate(at: Date, cfg: Config = defaultConfig): string {
  return format(new TZDate(at.getTime(), cfg.timezone), "yyyy-MM-dd");
}

/** Midnight (business timezone) of the day containing `at`. */
export function startOfLocalDay(at: Date, cfg: Config = defaultConfig): Date {
  return localDateTime(localDate(at, cfg), "00:00", cfg.timezone);
}

/** A local calendar date shifted by whole months ("2026-12-03", 12 → "2027-12-03"). */
export function shiftMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return format(addMonths(new Date(Date.UTC(y, m - 1, d, 12)), months), "yyyy-MM-dd");
}

/** "Dec 3, 2027" for a local calendar date. */
export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return format(new Date(y, m - 1, d), "MMM d, yyyy");
}

/** A local calendar date shifted by whole days ("2027-01-16", -3 → "2027-01-13"). */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return format(addDays(new Date(Date.UTC(y, m - 1, d, 12)), days), "yyyy-MM-dd");
}

/**
 * Add "daytime" minutes: only time between daytime_start and daytime_end
 * (08:00–21:00 PT) counts. Used for vendor reply windows and reminders.
 */
export function addDaytimeMinutes(from: Date, minutes: number, cfg: Config = defaultConfig): Date {
  let remaining = minutes;
  let day = localDate(from, cfg);
  let cursor = from;
  for (let guard = 0; guard < 400; guard++) {
    const open = localDateTime(day, cfg.timers.daytime_start, cfg.timezone);
    const close = localDateTime(day, cfg.timers.daytime_end, cfg.timezone);
    const start = cursor > open ? cursor : open;
    if (start < close) {
      const available = (close.getTime() - start.getTime()) / 60000;
      if (remaining <= available) return new Date(start.getTime() + remaining * 60000);
      remaining -= available;
    }
    day = shiftDate(day, 1);
    cursor = localDateTime(day, "00:00", cfg.timezone);
  }
  throw new Error("addDaytimeMinutes: window longer than 400 days");
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** A clock that only moves when a test tells it to. Tests never sleep. */
export class FakeClock implements Clock {
  private t: number;
  constructor(start: Date) {
    this.t = start.getTime();
  }
  now(): Date {
    return new Date(this.t);
  }
  set(at: Date): void {
    this.t = at.getTime();
  }
  advanceMinutes(n: number): void {
    this.t += n * 60000;
  }
  advanceHours(n: number): void {
    this.advanceMinutes(n * 60);
  }
}

/**
 * The first moment at or after `at` outside the quiet hours (business timezone), e.g. 23:30 to 08:00.
 * A time inside the window moves to its end: tonight's 23:45 → tomorrow 08:00, 06:00 → today 08:00.
 */
export function afterQuietHours(at: Date, quietFrom: string, quietUntil: string, cfg: Config = defaultConfig): Date {
  const hm = format(new TZDate(at.getTime(), cfg.timezone), "HH:mm");
  const day = localDate(at, cfg);
  const wraps = quietFrom > quietUntil; // e.g. 23:30 → 08:00 crosses midnight
  const inQuiet = wraps ? hm >= quietFrom || hm < quietUntil : hm >= quietFrom && hm < quietUntil;
  if (!inQuiet) return at;
  const endDay = wraps && hm >= quietFrom ? shiftDate(day, 1) : day;
  return localDateTime(endDay, quietUntil, cfg.timezone);
}
