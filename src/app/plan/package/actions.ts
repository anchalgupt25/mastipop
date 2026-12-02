"use server";
// Server actions for the host's package screen (flow 03). The package belongs to this browser's
// intake, and only once the plan is confirmed and the email verified (flow 02 step 13).
// What leaves the server is the host's view only: never what a pro is offered, the commission,
// or a pro's name or contact details (hard rule 5).
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { config } from "@/config";
import { bookings } from "@/db/schema";
import { CATEGORIES, type Category } from "@/intake/fields";
import { getIntake, type IntakeState } from "@/intake/session";
import { AREA_LABEL } from "@/package/areas";
import type { LeftOut, PricedOption } from "@/package/build";
import { partyProgress, type Flag } from "@/package/progress";
import type { Snapshot } from "@/package/store";
import { serverDb } from "@/server/db";
import { chooseOption, openPackage } from "@/server/package";
import { systemClock } from "@/time";

const deps = () => ({ db: serverDb(), clock: systemClock, config });

export interface HostLine {
  area: Category;
  label: string;
  /** What the pro is, never who: "Decorator, vetted by MastiPop". */
  who: string;
  sample: boolean;
  pkgId: string;
  name: string;
  includes: string | null;
  why: string[];
  priceCents: number;
  travelCents: number;
  paidDirect: boolean;
  mustHave: boolean;
}

export interface HostOption {
  pkgId: string;
  name: string;
  includes: string | null;
  sample: boolean;
  priceCents: number;
}

export type PackageView =
  | { kind: "not_ready"; flags: Flag[] }
  | { kind: "nothing_asked"; flags: Flag[] }
  | { kind: "over_budget"; flags: Flag[]; budgetCents: number; gapCents: number; mustHaves: { label: string; minCents: number }[] }
  | {
      kind: "ok";
      flags: Flag[];
      title: string;
      version: number;
      lines: HostLine[];
      options: Partial<Record<Category, HostOption[]>>;
      leftOut: { label: string; text: string }[];
      totalCents: number;
      feeCents: number;
      paidDirectCents: number;
      budgetCents: number | null;
      budgetFirm: boolean | null;
      overBudgetCents: number;
      anySample: boolean;
      error?: string;
    };

const WHO: Record<Category, string> = {
  decor: "Decorator",
  cake: "Baker",
  activities: "Activity host",
  photography: "Photographer",
  return_gifts: "Return-gift maker",
  rentals: "Party rentals",
};

function who(l: PricedOption): string {
  if (l.area === "cake" && l.paidDirect) return "Home baker, vetted by MastiPop. Paid directly to your baker.";
  return `${WHO[l.area]}, vetted by MastiPop`;
}

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function leftOutText(l: LeftOut): { label: string; text: string } {
  const label = AREA_LABEL[l.area];
  switch (l.reason) {
    case "host_buys":
      return { label, text: "You're getting these yourself." };
    case "host_brings":
      return { label, text: "You're bringing your own." };
    case "budget":
      return { label, text: `Left out to stay within your budget. Adding it back starts at ${money(l.addBackCents)}.` };
    case "no_pro":
      return { label, text: "We don't have a pro for this near you yet. Ask Mia and the team will look." };
  }
}

function title(state: IntakeState): string {
  const names = state.brief.child?.names;
  if (state.brief.occasion === "baby_shower") return "Made for your baby shower";
  if (names?.length) return `Made for ${names.join(" and ")}`;
  return "Made for your party";
}

async function flagsFor(state: IntakeState): Promise<Flag[]> {
  const [bk] = await serverDb().select({ state: bookings.state }).from(bookings).where(eq(bookings.id, state.bookingId));
  return partyProgress({ started: true, stepNumber: 13, intakeCompleted: state.intakeCompleted, bookingState: bk?.state ?? "INTAKE" }, config);
}

async function hostView(state: IntakeState, s: Snapshot, error?: string): Promise<PackageView> {
  const options: Partial<Record<Category, HostOption[]>> = {};
  for (const [area, list] of Object.entries(s.options) as [Category, PricedOption[]][]) {
    options[area] = list.map((o) => ({ pkgId: o.pkgId, name: o.name, includes: o.includes, sample: o.sample, priceCents: o.hostLineCents }));
  }
  return {
    kind: "ok",
    flags: await flagsFor(state),
    title: title(state),
    version: s.version,
    lines: s.lines.map((l) => ({
      area: l.area,
      label: l.label,
      who: who(l),
      sample: l.sample,
      pkgId: l.pkgId,
      name: l.name,
      includes: l.includes,
      why: l.why,
      priceCents: l.hostLineCents,
      travelCents: l.travelFeeCents,
      paidDirect: l.paidDirect,
      mustHave: l.mustHave,
    })),
    options,
    leftOut: s.leftOut.map(leftOutText),
    totalCents: s.totalCents,
    feeCents: s.feeCents,
    paidDirectCents: s.paidDirectCents,
    budgetCents: s.budgetCents,
    budgetFirm: s.budgetFirm,
    overBudgetCents: s.overBudgetCents,
    anySample: s.lines.some((l) => l.sample),
    ...(error ? { error } : {}),
  };
}

async function readyIntake(): Promise<IntakeState | null> {
  const id = (await cookies()).get("mp_intake")?.value;
  if (!id) return null;
  try {
    const state = await getIntake(deps(), id);
    return state.intakeCompleted && state.hasEmail ? state : null;
  } catch {
    return null;
  }
}

export async function loadPackage(): Promise<PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  const r = await openPackage(deps(), { bookingId: state.bookingId, sessionId: state.sessionId, hostId: state.hostId });
  const flags = await flagsFor(state);
  if (r.status === "ok") return hostView(state, r.snapshot);
  if (r.status === "over_budget") {
    return { kind: "over_budget", flags, budgetCents: r.budgetCents, gapCents: r.gapCents, mustHaves: r.mustHaves.map((m) => ({ label: AREA_LABEL[m.area], minCents: m.minCents })) };
  }
  return { kind: "nothing_asked", flags };
}

export async function pickOption(area: string, pkgId: string, version: number): Promise<PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  if (!(CATEGORIES as readonly string[]).includes(area) || typeof pkgId !== "string" || !Number.isInteger(version)) return loadPackage();
  const r = await chooseOption(deps(), { bookingId: state.bookingId, sessionId: state.sessionId, area: area as Category, pkgId: pkgId.slice(0, 64), expectedVersion: version });
  if (r.ok) return hostView(state, r.snapshot);
  return r.snapshot ? hostView(state, r.snapshot, r.reason) : loadPackage();
}
