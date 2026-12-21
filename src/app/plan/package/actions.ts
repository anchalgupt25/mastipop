"use server";
// Server actions for the host's package screen (flow 03). The package belongs to this browser's
// intake, and only once the plan is confirmed and the email verified (flow 02 step 13).
// What leaves the server is the host's view only: never what a pro is offered, the commission,
// or a pro's name or contact details (hard rule 5).
import { quoteMia } from "@/server/quote-mia";
import { pastWorkIds } from "@/server/past-work";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { config } from "@/config";
import { bookings, hosts } from "@/db/schema";
import { CATEGORIES, type Category } from "@/intake/fields";
import { getIntake, type IntakeState } from "@/intake/session";
import { AREA_LABEL } from "@/package/areas";
import { needsSize, type LeftOut, type PricedOption } from "@/package/build";
import { partyProgress, type Flag } from "@/package/progress";
import { latestSnapshot, type Snapshot } from "@/package/store";
import { serverDb } from "@/server/db";
import { chooseOption, openPackage, pickSize, toggleAddOn } from "@/server/package";
import { bookingJobs } from "@/server/booking";
import { friendlyDate, friendlyLocal, localDate as localDateOf, shiftDate as shiftDateOf, systemClock } from "@/time";
import { serverSenders } from "@/server/senders";
import { bakerToPay, book, bookingPayments, holdDate, hostPaidBaker, planFor, studioVisits } from "@/server/booking";
import { answer } from "@/intake/session";
import { ensureInvite, partyHeadcount } from "@/server/invites";

const deps = () => ({ db: serverDb(), clock: systemClock, config });
const bookingDeps = () => ({ ...deps(), send: serverSenders(serverDb()) });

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
  /** Makeup and hair: the city the family goes to. The address comes after booking. */
  where: string | null;
  paidDirect: boolean;
  mustHave: boolean;
  /** Flow 10: decor quoted in two sizes; the family picks one (none preselected). */
  sizes: { key: "backdrop_cents" | "full_cents"; label: string; priceCents: number; ourPick: boolean }[];
  size: string | null;
  /** Made from the family's own picture. */
  fromPicture: boolean;
  /** Flow 10 part 4: past work photo ids for this line's pro, shown with no name. */
  pastWork: string[];
  /** Came from an add-on the family switched on. */
  addOn: boolean;
}

export interface HostAddOn {
  area: Category;
  label: string;
  name: string;
  includes: string | null;
  line: string;
  priceCents: number;
  on: boolean;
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
  /** The MastiPop team is checking Mia's pick (decisions 2026-12-10). */
  | { kind: "in_review"; flags: Flag[]; byText: string | null; email: string | null }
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
      /** Flow 10: photography, switched off until they add it. */
      addOns: HostAddOn[];
      /** A decor size still to pick: the total is a "from" price and the date can't be held yet. */
      needsSize: boolean;
      /** Where the package is: draft (can change, Hold my date), held (pros being confirmed), ready (Book by), booked, expired. */
      stage: Stage;
      /** "I'll confirm your pros by …" (a preview before the hold). */
      promiseText: string;
      holdUntilText: string | null;
      partyDateText: string | null;
      confirmed: { label: string; status: "confirmed" | "asking" | "next" }[];
      depositCents: number;
      refundHours: number;
    };

export type Stage = "draft" | "held" | "ready" | "booked" | "expired";

const STAGE: Record<string, Stage> = { PACKAGE_SHOWN: "draft", HELD: "held", APPROVED: "held", SOURCING: "held", NEEDS_ATTENTION: "held", CONFIRMED: "ready", EXPIRED: "expired" };

const WHO: Record<Category, string> = {
  decor: "Decorator",
  cake: "Baker",
  activities: "Activity host",
  photography: "Photographer",
  return_gifts: "Return-gift maker",
  rentals: "Party rentals",
  makeup: "Makeup artist",
  hair: "Hair stylist",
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
      // §1.4 rule 12: the line stays, with no price; the team finds a pro.
      return { label, text: `We're finding you ${/^[aeiou]/i.test(WHO[l.area]) ? "an" : "a"} ${WHO[l.area].toLowerCase()}. We'll add their price before you book.` };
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
  const db = serverDb();
  const now = systemClock.now();
  const [b] = await db.select().from(bookings).where(eq(bookings.id, state.bookingId));
  const stage: Stage = STAGE[b.state] ?? "booked";
  const promised = b.promisedAt ?? new Date(now.getTime() + config.timers.promise_hours_after_hold * 3_600_000);
  const js = await bookingJobs(db, state.bookingId);
  const confirmed = s.lines.map((l) => {
    const j = js.find((x) => x.area === l.area);
    return { label: l.label, status: j?.state === "HELD" || j?.state === "BOOKED" ? ("confirmed" as const) : j ? ("asking" as const) : ("next" as const) };
  });
  const partyDate = b.partyDate ? String(b.partyDate) : null;
  const deposit = partyDate ? planFor(s.collectedCents, partyDate, now, config)[0].amountCents : 0;
  const pastWork = new Map<string, string[]>();
  for (const l of s.lines) if (!l.sample) pastWork.set(l.area, await pastWorkIds(db, l.vendorId, l.area));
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
      where: l.where ?? null,
      paidDirect: l.paidDirect,
      mustHave: l.mustHave,
      sizes: (l.sizes ?? []).length > 1 ? l.sizes!.map((x) => ({ key: x.key, label: x.label, priceCents: x.hostLineCents, ourPick: x.ourPick })) : [],
      size: l.size ?? null,
      fromPicture: !!l.quote,
      pastWork: pastWork.get(l.area) ?? [],
      addOn: !!l.addOn,
    })),
    addOns: (s.addOns ?? []).map((a) => ({ area: a.area, label: a.label, name: a.name, includes: a.includes, line: a.why[0] ?? "", priceCents: a.hostLineCents, on: s.lines.some((l) => l.area === a.area) })),
    needsSize: s.lines.some(needsSize),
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
    stage,
    promiseText: friendlyLocal(promised, config),
    holdUntilText: b.holdUntil ? friendlyLocal(b.holdUntil, config) : null,
    partyDateText: partyDate ? friendlyDate(partyDate) : null,
    confirmed,
    depositCents: deposit,
    refundHours: config.cancellation.full_refund_within_hours_of_booking,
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
  const r = await openPackage({ ...bookingDeps(), quoteMia: quoteMia(serverDb()) }, { bookingId: state.bookingId, sessionId: state.sessionId, hostId: state.hostId });
  const flags = await flagsFor(state);
  if (r.status === "ok") return hostView(state, r.snapshot);
  if (r.status === "in_review") {
    const [h] = state.hostId ? await serverDb().select({ email: hosts.email }).from(hosts).where(eq(hosts.id, state.hostId)) : [];
    return { kind: "in_review", flags, byText: r.dueAt ? friendlyLocal(r.dueAt, config) : null, email: h?.email ?? null };
  }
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

/** Flow 10: the family picks a decor size. */
export async function chooseSize(area: string, size: string, version: number): Promise<PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  if (!(CATEGORIES as readonly string[]).includes(area) || !["backdrop_cents", "full_cents"].includes(size) || !Number.isInteger(version)) return loadPackage();
  const r = await pickSize(deps(), { bookingId: state.bookingId, sessionId: state.sessionId, area: area as Category, size: size as "backdrop_cents" | "full_cents", expectedVersion: version });
  if (r.ok) return hostView(state, r.snapshot);
  return r.snapshot ? hostView(state, r.snapshot, r.reason) : loadPackage();
}

/** Flow 10: the family adds or removes an add-on (photography). */
export async function switchAddOn(area: string, on: boolean, version: number): Promise<PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  if (!(CATEGORIES as readonly string[]).includes(area) || typeof on !== "boolean" || !Number.isInteger(version)) return loadPackage();
  const r = await toggleAddOn(deps(), { bookingId: state.bookingId, sessionId: state.sessionId, area: area as Category, on, expectedVersion: version });
  if (r.ok) return hostView(state, r.snapshot);
  return r.snapshot ? hostView(state, r.snapshot, r.reason) : loadPackage();
}

// ---------- after the package: hold, book, my party ----------

export async function holdMyDate(): Promise<PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  const r = await holdDate(bookingDeps(), { bookingId: state.bookingId, sessionId: state.sessionId, hostId: state.hostId });
  const view = await loadPackage();
  return !r.ok && view.kind === "ok" ? { ...view, error: r.reason } : view;
}

export interface BookView {
  kind: "book";
  flags: Flag[];
  title: string;
  stage: Stage;
  needVenue: boolean;
  venueName: string | null;
  depositCents: number;
  collectedCents: number;
  totalCents: number;
  paidDirectCents: number;
  plan: { label: string; pct: string; whenText: string; amountCents: number }[];
  zelleTo: string;
  memo: string;
  cancelRules: string[];
  holdUntilText: string | null;
  error?: string;
}

function cancelRules(): string[] {
  const c = config.cancellation;
  const pre = config.host_payments.schedule[1];
  return [
    `Cancel within ${c.full_refund_within_hours_of_booking} hours of booking: your deposit back in full.`,
    `After that, before the ${pre.pct}% payment: the deposit is kept, and nothing more is charged.`,
    `After the ${pre.pct}% payment, before party day: ${c.refund_pct_of_pre_party_payment_default}% of that payment back.`,
    "On party day: no refund, and the last payment is still due.",
  ];
}

export async function loadBook(): Promise<BookView | PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  const db = serverDb();
  const [b] = await db.select().from(bookings).where(eq(bookings.id, state.bookingId));
  const s = await latestSnapshot(db, state.bookingId);
  if (!s || !b.partyDate) return loadPackage();
  const now = systemClock.now();
  const plan = planFor(s.collectedCents, String(b.partyDate), now, config);
  const pcts = config.host_payments.schedule.map((x) => (typeof x.pct === "number" ? `${x.pct}%` : `${100 - (config.host_payments.schedule[0].pct as number) - (config.host_payments.schedule[1].pct as number)}%`));
  const brief = state.brief;
  return {
    kind: "book",
    flags: await flagsFor(state),
    title: title(state),
    stage: STAGE[b.state] ?? "booked",
    needVenue: b.venueStatus !== "booked",
    venueName: brief.venue_pick?.name ?? null,
    depositCents: plan[0].amountCents,
    collectedCents: s.collectedCents,
    totalCents: s.totalCents,
    paidDirectCents: s.paidDirectCents,
    plan: plan.map((p, i) => ({
      label: p.kind === "deposit" ? "Today, to book" : p.kind === "pre_party" ? `${config.host_payments.schedule[1].due_days_before} days before` : "Party morning",
      pct: pcts[i],
      whenText: dueWords(p.kind, p.dueAt),
      amountCents: p.amountCents,
    })),
    zelleTo: config.host_payments.zelle_to,
    memo: b.ref ?? "",
    cancelRules: cancelRules(),
    holdUntilText: b.holdUntil ? friendlyLocal(b.holdUntil, config) : null,
  };
}

/** The venue is booked: save its address (the same check as the chat's venue answer). */
export async function saveBookedVenue(address: string): Promise<BookView | PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  const a = await answer(deps(), { sessionId: state.sessionId, field: "venue", value: { address: String(address ?? "").trim().slice(0, 300) } });
  if (!a.ok) {
    const v = await loadBook();
    return v.kind === "book" ? { ...v, error: a.reason } : v;
  }
  await answer(deps(), { sessionId: state.sessionId, field: "venue_status", value: "booked" });
  return loadBook();
}

export async function confirmBook(): Promise<{ ok: boolean; error?: string }> {
  const state = await readyIntake();
  if (!state) return { ok: false, error: "Please open your plan again." };
  const r = await book(bookingDeps(), { bookingId: state.bookingId, sessionId: state.sessionId, hostId: state.hostId });
  return r.ok ? { ok: true } : { ok: false, error: r.reason };
}

export interface PartyView {
  kind: "party";
  flags: Flag[];
  title: string;
  partyDateText: string;
  daysToGo: number;
  payments: { kind: string; amountCents: number; whenText: string; status: string }[];
  baker: { name: string; zelle: string | null; amountCents: number; hostPaid: boolean; bakerReceived: boolean } | null;
  /** Makeup and hair: where the family goes before the party (hard rule 5 exception, after booking only). */
  studio: { label: string; name: string; city: string | null; address: string | null }[];
  pros: string[];
  steps: { when: string; what: string; k: "done" | "next" | "up" }[];
  /** Invites (flow 04): whether the design is approved, and who said yes so far. */
  invite: { approved: boolean; yesAdults: number; yesKids: number; replies: number };
}

export async function loadParty(): Promise<PartyView | PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  const db = serverDb();
  const [b] = await db.select().from(bookings).where(eq(bookings.id, state.bookingId));
  if (!b.partyDate || !b.bookedAt) return loadPackage();
  const now = systemClock.now();
  const partyDate = String(b.partyDate);
  const daysToGo = Math.max(0, Math.round((Date.parse(`${partyDate}T00:00:00Z`) - Date.parse(`${localDateOf(now)}T00:00:00Z`)) / 86_400_000));
  const ps = (await bookingPayments(db, [state.bookingId])).filter((p) => p.payee === "mastipop");
  const js = await bookingJobs(db, state.bookingId);
  const brief = state.brief;
  const pre = ps.find((p) => p.kind === "pre_party");
  const day = ps.find((p) => p.kind === "party_day");
  const dep = ps.find((p) => p.kind === "deposit");
  const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const inv = await ensureInvite(deps(), state.bookingId);
  const count = (await partyHeadcount(db, state.bookingId)) ?? { yes: { replies: 0, adults: 0, kids: 0 }, maybe: { replies: 0, adults: 0, kids: 0 }, no: { replies: 0 } };
  const approved = !!inv?.designApprovedAt;
  return {
    kind: "party",
    flags: partyProgress(
      { started: true, stepNumber: 13, intakeCompleted: true, bookingState: b.state, daysToParty: daysToGo, invitesApproved: approved, comingCount: count.yes.adults + count.yes.kids },
      config,
    ),
    invite: { approved, yesAdults: count.yes.adults, yesKids: count.yes.kids, replies: count.yes.replies + count.maybe.replies + count.no.replies },
    title: brief.child?.names?.[0] ? `${brief.child.names[0]}'s party` : brief.occasion === "baby_shower" ? "Your baby shower" : "Your party",
    partyDateText: friendlyDate(partyDate),
    daysToGo,
    payments: ps.map((p) => ({ kind: p.kind, amountCents: p.amountCents, whenText: dueWords(p.kind, p.dueAt), status: p.status })),
    baker: await bakerToPay(db, state.bookingId),
    studio: (await studioVisits(db, state.bookingId)).map((v) => ({ label: AREA_LABEL[v.area], name: v.name, city: v.city, address: v.address })),
    pros: js.map((j) => WHO[j.area as Category] ?? j.area),
    steps: [
      { when: "Today", what: dep?.status === "received" ? `Booked. Your ${money(dep.amountCents)} arrived, thank you` : `Booked. I'll confirm your ${money(dep?.amountCents ?? 0)} once it shows up`, k: "done" },
      { when: "Now", what: approved ? "Share your invite and watch the RSVPs come in" : "Make your invite and share the link", k: "next" },
      ...(pre ? [{ when: friendlyDate(localDateOf(pre.dueAt, config)), what: `${money(pre.amountCents)} due by Zelle (${config.host_payments.schedule[1].pct}%)`, k: "up" as const }] : []),
      { when: friendlyDate(shiftDateOf(partyDate, -1)), what: "Your pros reconfirm, and you hear \"All set\"", k: "up" },
      ...(day ? [{ when: friendlyDate(partyDate), what: `${money(day.amountCents)} by ${clock12(config.host_payments.schedule[2].due_local_time_default ?? "09:00")}, then party`, k: "up" as const }] : []),
    ],
  };
}

/** "Today", "Wed, Feb 17" (due that day) or "Sat, Feb 20, by 9 am". */
function dueWords(kind: string, dueAt: Date): string {
  if (kind === "deposit") return "Today";
  const day = friendlyDate(localDateOf(dueAt, config));
  return kind === "party_day" ? `${day}, by ${clock12(config.host_payments.schedule[2].due_local_time_default ?? "09:00")}` : day;
}

/** "09:00" → "9 am", "18:30" → "6:30 pm". */
function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

export async function iPaidMyBaker(): Promise<PartyView | PackageView> {
  const state = await readyIntake();
  if (!state) return { kind: "not_ready", flags: [] };
  await hostPaidBaker(bookingDeps(), state.bookingId);
  return loadParty();
}
