// My jobs (flow 11): the parties a pro is on, with where each one stands, and the private calendar feed.
// Scoped view (hard rule 5): the pro sees the date, part of day, city, occasion, kids, theme, what they
// bring and what they're paid. Never the host's name, contact, budget, or the address (none is kept here).
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings, jobs, vendors } from "@/db/schema";
import { hmac, newToken } from "@/auth/crypto";
import { cityForZip } from "@/geo/zip-city";
import { localDateTime, shiftDate } from "@/time";

/** Job states a pro sees. OPEN jobs have no pro yet. */
const SHOWN = ["SOURCING", "HELD", "BOOKED", "ARRIVED", "DONE", "PAID", "CANCELLED"] as const;

export const JOB_STATUS: Record<string, { label: string; detail: string }> = {
  SOURCING: { label: "Asked", detail: "The MastiPop team will check this date with you." },
  HELD: { label: "You said yes", detail: "We're holding it while the family books. Keep the date free." },
  BOOKED: { label: "Booked", detail: "The family has booked. It's on." },
  ARRIVED: { label: "Today", detail: "Have a lovely party." },
  DONE: { label: "Done", detail: "Your payment is on its way." },
  PAID: { label: "Paid", detail: "Paid. Thank you." },
  CANCELLED: { label: "Cancelled", detail: "This party isn't going ahead with you." },
};

const OCCASION: Record<string, string> = { birthday: "Birthday", baby_shower: "Baby shower", other: "Party" };
const PART: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

export interface MyJob {
  id: string;
  state: string;
  status: string;
  detail: string;
  date: string | null;
  timeOfDay: string | null;
  when: string;
  city: string | null;
  occasion: string;
  kids: number | null;
  theme: string | null;
  what: string | null;
  payCents: number | null;
  paidDirect: boolean;
  /** Days that hold the pro's time (asked, yes, booked, on the day). */
  holdsDate: boolean;
}

const HOLDS = new Set(["SOURCING", "HELD", "BOOKED", "ARRIVED"]);

function whenWords(date: string | null, part: string | null): string {
  if (!date) return "Date to be set";
  const d = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return part && PART[part] ? `${d}, ${PART[part].toLowerCase()}` : d;
}

/** The pro's jobs, soonest first; past and cancelled ones after the coming ones. */
export async function myJobs(db: Database, vendorId: string, today: string): Promise<{ coming: MyJob[]; past: MyJob[] }> {
  const rows = await db
    .select({ j: jobs, b: { date: bookings.partyDate, timeOfDay: bookings.timeOfDay, zip: bookings.zip, occasion: bookings.occasion, kids: bookings.kids, theme: bookings.theme } })
    .from(jobs)
    .innerJoin(bookings, eq(bookings.id, jobs.bookingId))
    .where(and(eq(jobs.vendorId, vendorId), inArray(jobs.state, [...SHOWN])))
    .orderBy(asc(bookings.partyDate), asc(jobs.createdAt));
  const all: MyJob[] = rows.map(({ j, b }) => ({
    id: j.id,
    state: j.state,
    status: JOB_STATUS[j.state]?.label ?? j.state,
    detail: j.state === "DONE" && j.paidDirect ? "Done. The family pays you directly." : (JOB_STATUS[j.state]?.detail ?? ""),
    date: b.date,
    timeOfDay: b.timeOfDay,
    when: whenWords(b.date, b.timeOfDay),
    city: cityForZip(b.zip),
    occasion: OCCASION[b.occasion ?? "other"] ?? "Party",
    kids: b.kids,
    theme: b.theme,
    what: j.name,
    payCents: j.vendorOfferCents,
    paidDirect: j.paidDirect,
    holdsDate: HOLDS.has(j.state),
  }));
  const coming = all.filter((x) => x.state !== "CANCELLED" && !["DONE", "PAID"].includes(x.state) && (!x.date || x.date >= today));
  const past = all.filter((x) => !coming.includes(x)).reverse();
  return { coming, past };
}

// ---------- the private calendar feed ----------

/** A new feed link for the pro (the old one stops working). Only its hash is kept. */
export async function newFeedToken(db: Database, vendorId: string): Promise<string> {
  const token = newToken();
  await db.update(vendors).set({ calendarFeedHash: hmac(`calfeed:${token}`) }).where(eq(vendors.id, vendorId));
  return token;
}

export async function hasFeed(db: Database, vendorId: string): Promise<boolean> {
  const [v] = await db.select({ h: vendors.calendarFeedHash }).from(vendors).where(eq(vendors.id, vendorId));
  return !!v?.h;
}

export async function stopFeed(db: Database, vendorId: string) {
  await db.update(vendors).set({ calendarFeedHash: null }).where(eq(vendors.id, vendorId));
}

/** The pro behind a feed link, or null. Removed pros get nothing. */
export async function vendorForFeed(db: Database, token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [v] = await db
    .select({ id: vendors.id, removedAt: vendors.removedAt })
    .from(vendors)
    .where(and(isNotNull(vendors.calendarFeedHash), eq(vendors.calendarFeedHash, hmac(`calfeed:${token}`))));
  return v && !v.removedAt ? v.id : null;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Folds lines longer than 75 octets, as calendar apps expect (RFC 5545 §3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let n = 75;
    while (Buffer.byteLength(rest.slice(0, n)) > 75) n--;
    out.push(rest.slice(0, n));
    rest = ` ${rest.slice(n)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/**
 * The pro's jobs as an iCalendar feed: jobs that hold their date (asked, yes, booked, on the day).
 * Asked and on-hold jobs are marked tentative. Times are the party's part of the day; no part = all day.
 */
export function jobsFeed(list: readonly MyJob[], cfg: Config, siteUrl: string, now: Date): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MastiPop//Pro jobs//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:MastiPop jobs", "X-PUBLISHED-TTL:PT6H", "REFRESH-INTERVAL;VALUE=DURATION:PT6H"];
  for (const j of list) {
    if (!j.date || !j.holdsDate) continue;
    const firm = j.state === "BOOKED" || j.state === "ARRIVED";
    lines.push("BEGIN:VEVENT", `UID:${j.id}@mastipop.com`, `DTSTAMP:${stamp(now)}`);
    const part = j.timeOfDay as keyof Config["pro_calendar"]["day_parts"] | null;
    if (part && cfg.pro_calendar.day_parts[part]) {
      const [from, to] = cfg.pro_calendar.day_parts[part];
      lines.push(`DTSTART:${stamp(localDateTime(j.date, from, cfg.timezone))}`, `DTEND:${stamp(localDateTime(j.date, to, cfg.timezone))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${j.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${shiftDate(j.date, 1).replace(/-/g, "")}`);
    }
    const title = `${firm ? "" : `${j.status}: `}MastiPop ${j.occasion.toLowerCase()}${j.what ? `, ${j.what}` : ""}`;
    const about = [
      j.detail,
      j.kids ? `${j.kids} kids` : null,
      j.theme ? `Theme: ${j.theme}` : null,
      j.payCents != null ? `You get ${money(j.payCents)}${j.paidDirect ? ", paid by the family" : ""}` : null,
      `Details: ${siteUrl.replace(/\/$/, "")}/pro/jobs`,
    ].filter(Boolean);
    lines.push(fold(`SUMMARY:${esc(title)}`), fold(`DESCRIPTION:${esc(about.join("\n"))}`), `STATUS:${firm ? "CONFIRMED" : "TENTATIVE"}`, "TRANSP:OPAQUE");
    if (j.city) lines.push(fold(`LOCATION:${esc(j.city)}`));
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
