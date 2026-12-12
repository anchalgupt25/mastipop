// The party's progress as bunting flags (host prototype, "garland"): before booking it's
// Plan → Package → Pros → Book → Invite (so hosts see invites come right after booking, flow 04);
// once booked it's Booked → Invites → Headcount → Party.
import type { Config } from "@/config";

export type FlagState = "done" | "active" | "todo";
export interface Flag {
  label: string;
  sub: string;
  state: FlagState;
}

export interface ProgressInput {
  /** Any answer given yet. */
  started: boolean;
  /** The intake step number the host is on (1–13). */
  stepNumber: number;
  intakeCompleted: boolean;
  bookingState: string;
  /** Days until the party, when booked. */
  daysToParty?: number | null;
  /** Invites (flow 04): the design is approved, and how many people said yes. */
  invitesApproved?: boolean;
  comingCount?: number;
}

const LAST_INTAKE_STEP = 13;
const BOOKED = ["BOOKED", "DETAILS_LOCKED", "PARTY_DAY", "COMPLETED", "CLOSED"];
const HELD = ["HELD", "APPROVED", "SOURCING", "NEEDS_ATTENTION"];

export function partyProgress(p: ProgressInput, cfg: Config): Flag[] {
  const deposit = `${cfg.host_payments.schedule[0].pct}%`;
  if (BOOKED.includes(p.bookingState)) {
    return [
      { label: "Booked", sub: `${deposit} sent`, state: "done" },
      p.invitesApproved
        ? { label: "Invites", sub: "Ready to share", state: "done" }
        : { label: "Invites", sub: "Make yours", state: "active" },
      p.invitesApproved
        ? { label: "Headcount", sub: `${p.comingCount ?? 0} coming`, state: "active" }
        : { label: "Headcount", sub: "After invites", state: "todo" },
      { label: "Party", sub: p.daysToParty != null ? `${p.daysToParty} days` : "Coming up", state: "todo" },
    ];
  }
  const shown = p.bookingState === "PACKAGE_SHOWN";
  const held = HELD.includes(p.bookingState);
  const confirmed = p.bookingState === "CONFIRMED";
  return [
    {
      label: "Plan",
      sub: p.intakeCompleted ? "Done" : `${Math.min(p.stepNumber, LAST_INTAKE_STEP)} of ${LAST_INTAKE_STEP}`,
      state: p.intakeCompleted ? "done" : "active",
    },
    {
      label: "Package",
      sub: held || confirmed ? "Held" : shown ? "Ready to tune" : p.bookingState === "PACKAGE_REVIEW" ? "Team checking" : p.intakeCompleted ? "Getting ready" : "After your plan",
      state: held || confirmed ? "done" : p.intakeCompleted ? "active" : "todo",
    },
    { label: "Pros", sub: confirmed ? "Confirmed" : held ? "Confirming" : "When you hold", state: confirmed ? "done" : held ? "active" : "todo" },
    { label: "Book", sub: `Pay ${deposit}`, state: confirmed ? "active" : "todo" },
    { label: "Invite", sub: "After you book", state: "todo" },
  ];
}

/** Screen-reader summary of the flags. */
export function progressLabel(flags: Flag[]): string {
  const words: Record<FlagState, string> = { done: "done", active: "in progress", todo: "to come" };
  return `Your party: ${flags.map((f) => `${f.label}, ${words[f.state]}`).join("; ")}.`;
}
