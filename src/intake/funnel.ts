// Funnel events (flow 09 § Host funnel). Only event names from the flow docs and allow-listed
// prop keys are stored: never a child's name, an address, a phone, an email or free text.
import type { Database } from "@/db";
import { funnelEvents } from "@/db/schema";

export const FUNNEL_EVENTS = [
  "decor_size_pick",
  "photography_addon_toggle",
  "quote_pick",
  "intake_start",
  "intake_step",
  "intake_skip",
  "intake_complete",
  "venue_help_shown",
  "venue_tentative",
  "venue_booked",
  "theme_ideas_shown",
  "activity_ideas_shown",
  "budget_options_shown",
  "photo_upload",
  "intake_early_save",
  "package_gate_shown",
  "package_gate_verified",
  "package_gate_abandoned",
  "host_invite_link_open",
  // test runs before launch (decisions 2026-12-22)
  "tester_link_open",
  // flow 03 (package)
  "package_view",
  // founder review first (decisions 2026-12-10): the parent waits, then gets the package
  "package_review_wait",
  "package_review_approved",
  "addon_toggle",
  "hold_tap",
  "book_tap",
  // flow 04 (invites); guest events use the invite id as the session id
  "invite_drafted",
  "invite_design_approved",
  "invite_shared",
  "invite_guest_added",
  "guest_view",
  "rsvp",
  "planned_with_click",
  // flow 05 (vendor onboarding) and flow 06 (vendor sign-in); session_id is the vendor id
  "vonb_start",
  "vonb_source",
  "vonb_ratecard_read",
  "vonb_email",
  "vonb_step",
  "vonb_drop",
  "vonb_submit",
  "vonb_approved",
  "signin_start",
  "otp_sent",
  "otp_verified",
  "otp_failed",
] as const;
export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];

const ALLOWED_PROPS = new Set(["n", "field", "source", "picked", "result", "valid", "count", "choice", "occasion", "city", "device", "error", "kind", "last_step", "channel", "area"]);

export interface FunnelEventInput {
  event: string;
  step?: string;
  screen?: string;
  props: Record<string, unknown>;
}

export function checkFunnelEvent(e: FunnelEventInput): { ok: true } | { ok: false; reason: string } {
  if (!(FUNNEL_EVENTS as readonly string[]).includes(e.event)) return { ok: false, reason: `unknown event ${e.event}` };
  for (const [k, v] of Object.entries(e.props)) {
    if (!ALLOWED_PROPS.has(k)) return { ok: false, reason: `prop ${k} is not allow-listed` };
    if (typeof v === "string" && v.length > 40) return { ok: false, reason: `prop ${k} is too long to be a label` };
  }
  return { ok: true };
}

export async function logFunnel(
  db: Database,
  e: FunnelEventInput & { sessionId: string; bookingId?: string; hostId?: string; source: "server" | "client"; device?: string; at?: Date },
) {
  const check = checkFunnelEvent(e);
  if (!check.ok) throw new Error(`funnel event rejected: ${check.reason}`);
  await db.insert(funnelEvents).values({
    sessionId: e.sessionId,
    bookingId: e.bookingId,
    hostId: e.hostId,
    event: e.event,
    step: e.step,
    screen: e.screen,
    props: e.props,
    source: e.source,
    device: e.device,
    ...(e.at ? { at: e.at } : {}),
  });
}
