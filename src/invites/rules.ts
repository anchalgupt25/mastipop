// Invite and RSVP rules (flow 04), pure so they can be tested table by table.
// Guest text is data (hard rule 6): it is trimmed, capped and stored, never acted on.
import type { Config } from "@/config";
import { INVITE_COLOURS, type InviteColour } from "@/db/schema";
import { shiftDate } from "@/time";

export interface InviteBrief {
  occasion?: string | null;
  child?: { names?: string[]; age_turning?: number | null } | null;
  theme?: string | null;
  time_of_day?: string | null;
}

export interface InviteDraft {
  headline: string;
  message: string;
  fromLine: string;
  colour: InviteColour;
  startTime: string;
  endTime: string | null;
  rsvpBy: string;
}

/** Usual party start for each part of the day; the host changes it in the builder. */
const START: Record<string, [string, string]> = {
  morning: ["10:30", "13:00"],
  afternoon: ["15:00", "17:30"],
  evening: ["17:00", "19:30"],
};

export function draftInvite(b: InviteBrief, partyDate: string, today: string, cfg: Config): InviteDraft {
  const name = b.child?.names?.filter(Boolean)[0]?.trim() || null;
  const age = b.child?.age_turning ?? null;
  const theme = b.theme?.trim() || null;
  const themeWords = theme ? `${theme.toLowerCase().endsWith("party") ? theme : `${theme} party`}` : "party";
  let headline: string;
  let message: string;
  let fromLine: string;
  if (b.occasion === "baby_shower") {
    headline = "You're invited to a baby shower";
    message = `Please join us${theme ? ` for a ${themeWords}` : ""} to celebrate the little one on the way. We'd love to see you there.`;
    fromLine = "With love, the parents-to-be";
  } else if (b.occasion === "birthday" && name) {
    headline = age != null ? `${name} turns ${age}` : `${name}'s birthday`;
    message = `Please join us for a ${themeWords} to celebrate ${name}${age != null ? `'s ${ordinal(age)} birthday` : "'s birthday"}. We'd love to see you there.`;
    fromLine = `With love, ${name}'s family`;
  } else {
    headline = "You're invited";
    message = `Please join us for a ${themeWords}. We'd love to see you there.`;
    fromLine = "With love, the family";
  }
  const [startTime, endTime] = START[b.time_of_day ?? ""] ?? START.afternoon;
  return { headline, message, fromLine, colour: "pink", startTime, endTime, rsvpBy: defaultRsvpBy(partyDate, today, cfg) };
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** RSVP-by can't be after T−7 (flow 04), nor before today. When the party is under a week away, today is the only choice. */
export function rsvpByRange(partyDate: string, today: string, cfg: Config): { min: string; max: string } {
  const latest = shiftDate(partyDate, -cfg.invites.rsvp_by_latest_days_before);
  return { min: today, max: latest < today ? today : latest };
}

export function defaultRsvpBy(partyDate: string, today: string, cfg: Config): string {
  const { min, max } = rsvpByRange(partyDate, today, cfg);
  const want = shiftDate(partyDate, -cfg.invites.rsvp_by_default_days_before);
  return want < min ? min : want > max ? max : want;
}

const clean = (s: unknown, max: number) =>
  String(s ?? "")
    // Control characters are noise in a name or note.
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

export interface DesignInput {
  headline: unknown;
  message: unknown;
  fromLine: unknown;
  colour: unknown;
  startTime: unknown;
  endTime: unknown;
  rsvpBy: unknown;
}

export function checkDesign(d: DesignInput, partyDate: string, today: string, cfg: Config): Checked<InviteDraft> {
  const headline = clean(d.headline, 80);
  const message = clean(d.message, 600);
  const fromLine = clean(d.fromLine, 80);
  if (!headline) return { ok: false, reason: "Please add a headline." };
  if (!message) return { ok: false, reason: "Please add a message for your guests." };
  if (!fromLine) return { ok: false, reason: "Please add who it's from." };
  const colour = String(d.colour ?? "");
  if (!(INVITE_COLOURS as readonly string[]).includes(colour)) return { ok: false, reason: "Please pick a colour." };
  const startTime = String(d.startTime ?? "");
  if (!TIME.test(startTime)) return { ok: false, reason: "Please pick a start time." };
  const endRaw = String(d.endTime ?? "");
  const endTime = endRaw ? endRaw : null;
  if (endTime && (!TIME.test(endTime) || endTime <= startTime)) return { ok: false, reason: "The end time needs to be after the start." };
  const rsvpBy = String(d.rsvpBy ?? "");
  const { min, max } = rsvpByRange(partyDate, today, cfg);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rsvpBy) || rsvpBy < min || rsvpBy > max) {
    return { ok: false, reason: `Please pick an RSVP-by date between ${min} and ${max}.` };
  }
  return { ok: true, value: { headline, message, fromLine, colour: colour as InviteColour, startTime, endTime, rsvpBy } };
}

export type RsvpResponse = "yes" | "maybe" | "no";

export interface RsvpInput {
  guestName: unknown;
  response: unknown;
  adults: unknown;
  kids: unknown;
  allergies: unknown;
  note: unknown;
}

export interface RsvpValue {
  guestName: string;
  response: RsvpResponse;
  adults: number;
  kids: number;
  allergies: string | null;
  note: string | null;
}

export function checkRsvp(r: RsvpInput, cfg: Config): Checked<RsvpValue> {
  const guestName = clean(r.guestName, 80);
  if (!guestName) return { ok: false, reason: "Please add your name." };
  const response = String(r.response ?? "");
  if (response !== "yes" && response !== "maybe" && response !== "no") return { ok: false, reason: "Please pick Yes, Maybe or Can't make it." };
  const max = cfg.invites.max_people_per_reply;
  const count = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "0") || 0));
  let adults = count(r.adults);
  let kids = count(r.kids);
  if (!Number.isInteger(adults) || !Number.isInteger(kids) || adults < 0 || kids < 0 || adults > max || kids > max) {
    return { ok: false, reason: `Please give a number from 0 to ${max}.` };
  }
  if (response === "no") {
    adults = 0;
    kids = 0;
  } else if (adults + kids === 0) {
    return { ok: false, reason: "How many of you are coming?" };
  }
  const allergies = response === "no" ? null : clean(r.allergies, 200) || null;
  const note = clean(r.note, 300) || null;
  return { ok: true, value: { guestName, response, adults, kids, allergies, note } };
}

export interface RsvpRow {
  guestName: string;
  response: RsvpResponse;
  adults: number;
  kids: number;
  allergies: string | null;
  note: string | null;
}

export interface Headcount {
  yes: { replies: number; adults: number; kids: number };
  maybe: { replies: number; adults: number; kids: number };
  no: { replies: number };
}

export function headcount(rows: RsvpRow[]): Headcount {
  const h: Headcount = { yes: { replies: 0, adults: 0, kids: 0 }, maybe: { replies: 0, adults: 0, kids: 0 }, no: { replies: 0 } };
  for (const r of rows) {
    if (r.response === "no") h.no.replies++;
    else {
      const b = h[r.response];
      b.replies++;
      b.adults += r.adults;
      b.kids += r.kids;
    }
  }
  return h;
}

/** "Allergies or diet: none" style answers are left out of the host's list of things to plan for. */
export function needsAttention(allergies: string | null): boolean {
  if (!allergies) return false;
  return !/^(none|no|nope|n\/?a|nil|nothing|no allergies)\.?$/i.test(allergies.trim());
}

/** The words a host pastes into WhatsApp or a text. Nothing about pros or prices. */
export function shareText(headline: string, url: string): string {
  return `${headline}. You're invited. Please RSVP here: ${url}`;
}

// ---------- Guests added by number (decisions 2026-12-15) ----------

/**
 * A guest's number as digits with country code (E.164 without the plus), or null. A 10-digit number is
 * taken as US; anything else needs its country code (a leading + or 00, or 11–15 digits).
 */
export function normalizePhone(raw: string): string | null {
  const s = String(raw ?? "").trim();
  if (!s || s.length > 30 || /[^\d\s()+.\-]/.test(s)) return null;
  let d = s.replace(/\D/g, "");
  if (s.startsWith("00")) d = d.slice(2);
  else if (!s.startsWith("+") && d.length === 10) d = `1${d}`;
  if (d.length === 11 && d.startsWith("1") && !/^1[2-9]\d{2}[2-9]\d{6}$/.test(d)) return null;
  return /^[1-9]\d{7,14}$/.test(d) ? d : null;
}

/** "14085551234" → "(408) 555-1234"; other countries "+44 7911123456". */
export function showPhone(d: string): string {
  return d.length === 11 && d.startsWith("1") ? `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}` : `+${d}`;
}

/** The message the host sends one guest, from their own phone. */
export function guestMessage(headline: string, guestName: string, url: string): string {
  const first = guestName.trim().split(/\s+/)[0];
  return `Hi ${first}! ${headline}. You're invited. Please RSVP here: ${url}`;
}

/** WhatsApp (opens the host's own WhatsApp to that number) or text, with the message ready. */
export function sendLinks(phone: string, message: string): { whatsapp: string; text: string } {
  return { whatsapp: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`, text: `sms:+${phone}?&body=${encodeURIComponent(message)}` };
}

export type GuestStatus = "not_sent" | "sent" | "opened" | "yes" | "maybe" | "no";
export function guestStatus(g: { sentAt: Date | null; openedAt: Date | null; response: RsvpResponse | null }): GuestStatus {
  return g.response ?? (g.openedAt ? "opened" : g.sentAt ? "sent" : "not_sent");
}
