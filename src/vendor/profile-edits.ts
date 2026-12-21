// "My profile" (flow 05, decisions 2026-12-14): a pro sees and edits their profile any time.
//   Signing up or asked for more: a change saves straight away.
//   Sent for review: it saves, and the founder's thread says what changed (they're reviewing it all).
//   Approved: it waits here for the founder. Clients keep seeing the approved profile until then.
// Code checks every change the same way in each case; the founder's Approve writes it through the same
// onboarding functions, in one transaction with the profile_edit transition. Mia never approves anything.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Senders } from "@/adapters";
import { opsAlertEmails } from "@/auth/ops";
import { config } from "@/config";
import type { Database } from "@/db";
import { vendorProfileEdits, vendorReviewNotes, vendors, type ProfileEditKind } from "@/db/schema";
import { SITE_URL } from "@/site";
import { transition } from "@/state/transition";
import { activitiesToAge, checkActivityAges, describeAges, type ActivityAges } from "./activity-ages";
import { categoryLabel, EVENT_TYPES, SPECIALTIES, specialtyLabel } from "./categories";
import { checkSeatingExtra, describeSeating, SEATING_EXTRA_NEEDED, seatingNeedsExtra, type KidsSeating } from "./kids-seating";
import { checkVendorField } from "./fields";
import { loadProfile } from "./load";
import { maxPackages } from "./pricing";
import {
  checkWorkLinks,
  confirmPackage,
  confirmSpecialties,
  removePackage,
  saveActivityAges,
  savePackage,
  saveVendorField,
  saveWorkLinks,
  setFlag,
  setKidsSeating,
  setSeatingExtra,
  type OnboardingDeps,
  type PackageSave,
} from "./onboarding";
import type { VendorProfile } from "./profile";
import { checkPackage, describePrice } from "./rate-card";

// ---------- when a change goes live ----------

export type EditMode = "direct" | "noted" | "review" | "locked";

const DIRECT = ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED"];
const NOTED = ["NEEDS_INFO", "IN_REVIEW"];
const REVIEW = ["APPROVED", "ACTIVE"];

/** Signing up: saved. Sent for review: saved and noted. Approved: waits for the founder. Else locked. */
export function editMode(state: string, removed = false): EditMode {
  if (removed) return "locked";
  if (DIRECT.includes(state)) return "direct";
  if (NOTED.includes(state)) return "noted";
  if (REVIEW.includes(state)) return "review";
  return "locked";
}

export const LOCKED_REASON = "Your profile can't be changed right now. Write to the team if something needs fixing.";
export const WAITING_NOTICE = "Thanks. The MastiPop team will check this change before clients see it.";
export const SAME_NOTICE = "That's what clients see now, so there's nothing to check.";

// ---------- what can change ----------

/** Fields a pro edits on My profile. Legal name, phone, email and Zelle go through the team (step-up rules). */
export const PROFILE_FIELDS = ["display_name", "business_name", "bio", "city", "service_area", "travel_fee_rule", "weekends", "events_done"] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

export const FIELD_LABELS: Record<ProfileField, string> = {
  display_name: "Name clients see",
  business_name: "Business name",
  bio: "About you",
  city: "City you work from",
  service_area: "Cities you travel to",
  travel_fee_rule: "Travel fee",
  weekends: "Weekends",
  events_done: "Events you've done",
};

export type ProfileChange =
  | { kind: "field"; field: ProfileField; value: unknown }
  | { kind: "specialties"; chip: string; picked: string[]; wantToTry?: string[] }
  | { kind: "activity_ages"; activity: string; ages: ActivityAges | null }
  | { kind: "kids_seating"; brings: boolean; costsMore?: boolean | null; extras?: Record<string, unknown> }
  | { kind: "package"; input: PackageSave }
  | { kind: "package_remove"; packageId: string }
  | { kind: "links"; instagram?: string; facebook?: string; website?: string };

export type ChangeResult = { ok: true; notice?: string; waiting?: boolean } | { ok: false; reason: string };

type Checked = { kind: ProfileEditKind; target: string; proposed: unknown; previous: unknown };

const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
/** Key order and empty values don't make two values different. */
function norm(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== null && x !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, norm(x)]),
    );
  }
  return v ?? null;
}

const FIELD_OF: Record<ProfileField, (p: VendorProfile) => unknown> = {
  display_name: (p) => p.displayName,
  business_name: (p) => p.businessName,
  bio: (p) => p.bio,
  city: (p) => p.city,
  service_area: (p) => p.serviceArea,
  travel_fee_rule: (p) => p.travelFeeRule,
  weekends: (p) => p.weekends,
  events_done: (p) => p.eventsDone,
};

const PKG_KEYS = ["name", "includes", "priceRule", "baseCents", "capKids", "extraPerKidCents", "rateCents", "minHours", "seatingExtraCents"] as const;
const pkgShape = (k: Record<string, unknown>, category: string) => ({ category, ...Object.fromEntries(PKG_KEYS.map((x) => [x, k[x] ?? null])) });

/** Checks a change against the live profile without writing anything. */
export function checkChange(p: VendorProfile, change: ProfileChange): { ok: true; value: Checked } | { ok: false; reason: string } {
  switch (change.kind) {
    case "field": {
      if (!(PROFILE_FIELDS as readonly string[]).includes(change.field)) return { ok: false, reason: "That can't be changed here. Write to the team and they'll help." };
      const c = checkVendorField(change.field, change.value);
      if (!c.ok) return c;
      return { ok: true, value: { kind: "field", target: change.field, proposed: c.value, previous: FIELD_OF[change.field](p) ?? null } };
    }
    case "specialties": {
      const options = SPECIALTIES[change.chip];
      if (!options || !p.categories.includes(change.chip)) return { ok: false, reason: "Let's add that kind of work first, then tell me more about it." };
      const ids = new Set(options.map((o) => o.id));
      const theirWords = (p.specialties[change.chip] ?? []).filter((x) => !ids.has(x));
      const items = [...new Set([...change.picked.filter((x) => ids.has(x)), ...theirWords])];
      const wantToTry = (change.wantToTry ?? []).filter((x) => ids.has(x) && !items.includes(x));
      return {
        ok: true,
        value: { kind: "specialties", target: change.chip, proposed: { items, wantToTry }, previous: { items: p.specialties[change.chip] ?? [], wantToTry: p.wantToTry[change.chip] ?? [] } },
      };
    }
    case "activity_ages": {
      if (!activitiesToAge(p).some((a) => a.key === change.activity)) return { ok: false, reason: "Let's add that activity first, then its ages." };
      let ages: ActivityAges | null = null;
      if (change.ages !== null) {
        const c = checkActivityAges(change.ages);
        if (!c.ok) return c;
        ages = c.value;
      }
      return { ok: true, value: { kind: "activity_ages", target: change.activity, proposed: ages, previous: p.activityAges[change.activity] ?? null } };
    }
    case "kids_seating": {
      if (!p.categories.includes("activities")) return { ok: false, reason: "This one is only for activities and games." };
      const seating: KidsSeating = { brings: change.brings === true, costsMore: change.brings === true && typeof change.costsMore === "boolean" ? change.costsMore : null };
      const extras: Record<string, number> = {};
      if (seating.costsMore === true) {
        // Every activity price keeps both amounts, so each needs its extra (the one it has, or a new one).
        for (const k of p.packages.filter((x) => x.category === "activities")) {
          const given = change.extras?.[k.id];
          if (given === undefined || given === null || given === "") {
            if (k.seatingExtraCents) extras[k.id] = k.seatingExtraCents;
            else return { ok: false, reason: `Add the extra for kids' tables and chairs on ${k.name}.` };
          } else {
            const c = checkSeatingExtra(given);
            if (!c.ok) return c;
            extras[k.id] = c.value;
          }
        }
      }
      const prevExtras = Object.fromEntries(p.packages.filter((x) => x.category === "activities" && x.seatingExtraCents).map((x) => [x.id, x.seatingExtraCents]));
      return {
        ok: true,
        value: { kind: "kids_seating", target: "", proposed: { ...seating, extras }, previous: p.kidsSeating ? { ...p.kidsSeating, extras: prevExtras } : null },
      };
    }
    case "package": {
      const { packageId, category, ...rest } = change.input;
      const chip = category || p.categories[0];
      if (!chip || !p.categories.includes(chip)) return { ok: false, reason: "Which of your services is this price for?" };
      const c = checkPackage(rest);
      if (!c.ok) return c;
      const old = packageId ? p.packages.find((k) => k.id === packageId) : undefined;
      if (packageId && !old) return { ok: false, reason: "I couldn't find that price." };
      if (!packageId && p.packages.length >= maxPackages(p.categories, config)) return { ok: false, reason: "That's plenty of prices for now. Change one of them instead." };
      if (seatingNeedsExtra(p, chip) && !c.value.seatingExtraCents) return { ok: false, reason: SEATING_EXTRA_NEEDED.replace(", then confirm", "") };
      const proposed = pkgShape({ ...c.value, seatingExtraCents: seatingNeedsExtra(p, chip) ? c.value.seatingExtraCents : null }, chip);
      return { ok: true, value: { kind: "package", target: packageId ?? `new:${crypto.randomUUID()}`, proposed, previous: old ? pkgShape(old as unknown as Record<string, unknown>, old.category) : null } };
    }
    case "package_remove": {
      const old = p.packages.find((k) => k.id === change.packageId);
      if (!old) return { ok: false, reason: "I couldn't find that price. It may already be removed." };
      if (p.packages.filter((k) => k.confirmed && k.id !== old.id).length === 0) return { ok: false, reason: "Keep at least one price so clients can book you. Add the new one first, then remove this one." };
      return { ok: true, value: { kind: "package_remove", target: old.id, proposed: { remove: true }, previous: pkgShape(old as unknown as Record<string, unknown>, old.category) } };
    }
    case "links": {
      const c = checkWorkLinks(change);
      if (!c.ok) return c;
      const fresh = c.value.filter((l) => !p.links.some((h) => h.url === l.url));
      return { ok: true, value: { kind: "links", target: "", proposed: { add: fresh.length ? fresh : c.value }, previous: p.links.map((l) => ({ kind: l.kind, url: l.url })) } };
    }
  }
}

/**
 * A change as it arrives from the browser (anyone can call a Server Action): only known shapes get
 * through, with strings and numbers where they should be. checkChange then checks the values.
 */
export function parseChange(raw: unknown): ProfileChange | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (x: unknown, max = 2000) => (typeof x === "string" ? x.slice(0, max) : undefined);
  const strs = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string").slice(0, 40).map((y) => y.slice(0, 80)) : []);
  switch (r.kind) {
    case "field":
      return typeof r.field === "string" && (PROFILE_FIELDS as readonly string[]).includes(r.field) ? { kind: "field", field: r.field as ProfileField, value: r.value } : null;
    case "specialties":
      return typeof r.chip === "string" ? { kind: "specialties", chip: r.chip, picked: strs(r.picked), wantToTry: strs(r.wantToTry) } : null;
    case "activity_ages":
      return typeof r.activity === "string" ? { kind: "activity_ages", activity: r.activity.slice(0, 80), ages: r.ages === null ? null : (r.ages as ActivityAges) } : null;
    case "kids_seating": {
      const extras = r.extras && typeof r.extras === "object" ? Object.fromEntries(Object.entries(r.extras as Record<string, unknown>).slice(0, 12).map(([k, v]) => [k.slice(0, 40), v])) : undefined;
      return { kind: "kids_seating", brings: r.brings === true, costsMore: typeof r.costsMore === "boolean" ? r.costsMore : null, extras };
    }
    case "package": {
      const i = r.input && typeof r.input === "object" ? (r.input as Record<string, unknown>) : null;
      if (!i || typeof i.category !== "string") return null;
      const input = { ...i, packageId: str(i.packageId, 40), category: i.category.slice(0, 40) } as PackageSave;
      if (!input.packageId) delete (input as { packageId?: string }).packageId;
      return { kind: "package", input };
    }
    case "package_remove":
      return typeof r.packageId === "string" ? { kind: "package_remove", packageId: r.packageId.slice(0, 40) } : null;
    case "links":
      return { kind: "links", instagram: str(r.instagram, 300), facebook: str(r.facebook, 300), website: str(r.website, 300) };
    default:
      return null;
  }
}

// ---------- in words, for the pro and the founder ----------

const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function changeLabel(kind: ProfileEditKind, target: string, proposed: unknown, previous: unknown): string {
  switch (kind) {
    case "field":
      return FIELD_LABELS[target as ProfileField] ?? target;
    case "specialties":
      return `What you do: ${categoryLabel(target)}`;
    case "activity_ages":
      return `Ages: ${activityName(target)}`;
    case "kids_seating":
      return "Kids' tables and chairs";
    case "package": {
      const name = (proposed as { name?: string })?.name ?? "price";
      return previous ? `Price: ${name}` : `New price: ${name}`;
    }
    case "package_remove":
      return `Remove price: ${(previous as { name?: string })?.name ?? "a price"}`;
    case "links":
      return "Your pages";
  }
}

const activityName = (key: string) => specialtyLabel("activities", key);

/** One value in words ("Not set" when empty). */
export function changeWords(kind: ProfileEditKind, target: string, value: unknown): string {
  if (value === null || value === undefined) return kind === "activity_ages" ? "Not given" : "Not set";
  switch (kind) {
    case "field":
      return fieldWords(target as ProfileField, value);
    case "specialties": {
      const v = value as { items: string[]; wantToTry: string[] };
      const done = v.items.map((x) => specialtyLabel(target, x)).join(", ") || "Not sure yet";
      return v.wantToTry.length ? `${done}. Would love to try: ${v.wantToTry.map((x) => specialtyLabel(target, x)).join(", ")}` : done;
    }
    case "activity_ages":
      return describeAges(value as ActivityAges);
    case "kids_seating": {
      const v = value as KidsSeating & { extras?: Record<string, number> };
      return describeSeating(v);
    }
    case "package":
    case "package_remove": {
      const v = value as Record<string, unknown> & { category: string; name: string; includes?: string | null };
      if ((value as { remove?: boolean }).remove) return "Removed";
      const price = describePrice(v as never, v.category);
      return [v.name, price, v.includes].filter(Boolean).join(" · ");
    }
    case "links": {
      const v = value as { add?: { url: string }[] } | { url: string }[];
      const list = Array.isArray(v) ? v : (v.add ?? []);
      return list.map((l) => l.url).join(", ") || "None";
    }
  }
}

function fieldWords(f: ProfileField, v: unknown): string {
  switch (f) {
    case "service_area":
      return ((v as { cities?: string[] }).cities ?? []).join(", ") || "Not set";
    case "travel_fee_rule": {
      const t = v as { free_cities?: string[]; fee_outside_cents?: number };
      if (!t.fee_outside_cents) return "No travel fee";
      return `Free in ${(t.free_cities ?? []).join(", ") || "your city"}, ${money(t.fee_outside_cents)} outside`;
    }
    case "weekends": {
      const w = v as { sat: boolean; sun: boolean };
      return [w.sat && "Saturdays", w.sun && "Sundays"].filter(Boolean).join(" and ") || "No weekends";
    }
    case "events_done":
      return (v as string[]).map((x) => EVENT_TYPES.find((e) => e.id === x)?.label ?? x).join(", ") || "None yet";
    default:
      return String(v) || "Not set";
  }
}

// ---------- writing a change ----------

/** Writes a checked change through the onboarding functions (their checks run again). */
async function apply(deps: OnboardingDeps, vendorId: string, change: ProfileChange): Promise<ChangeResult> {
  const d = { ...deps, override: true };
  const ok = (r: { ok: boolean; reason?: string }): ChangeResult => (r.ok ? { ok: true } : { ok: false, reason: r.reason ?? "That didn't save." });
  switch (change.kind) {
    case "field":
      return ok(await saveVendorField(d, vendorId, change.field, change.value));
    case "specialties":
      return ok(await confirmSpecialties(d, vendorId, change.chip, change.picked, change.wantToTry ?? []));
    case "activity_ages":
      return ok(await saveActivityAges(d, vendorId, change.activity, change.ages));
    case "kids_seating": {
      const p = await loadProfile(deps.db, vendorId);
      const checked = checkChange(p, change);
      if (!checked.ok) return checked;
      const extras = (checked.value.proposed as { extras: Record<string, number> }).extras;
      const wasConfirmed = new Set(p.packages.filter((k) => k.confirmed).map((k) => k.id));
      const r = await setKidsSeating(d, vendorId, { brings: change.brings, costsMore: change.costsMore ?? null });
      if (!r.ok) return ok(r);
      for (const [id, cents] of Object.entries(extras)) {
        const e = await setSeatingExtra(d, vendorId, id, cents);
        if (!e.ok) return ok(e);
        // The extra was what held the price back, so a price they'd confirmed stays confirmed.
        if (wasConfirmed.has(id)) {
          const c = await confirmPackage(d, vendorId, id);
          if (!c.ok) return ok(c);
        }
      }
      if (p.flags.prices_done) await setFlag(d, vendorId, "prices_done");
      return { ok: true };
    }
    case "package": {
      const p = await loadProfile(deps.db, vendorId);
      const r = await savePackage(d, vendorId, change.input);
      if (!r.ok) return ok(r);
      // Saving on My profile is the pro's Confirm tap: the button says so.
      const c = await confirmPackage(d, vendorId, r.packageId!);
      if (!c.ok) return ok(c);
      if (p.flags.prices_done) await setFlag(d, vendorId, "prices_done");
      return { ok: true };
    }
    case "package_remove":
      return ok(await removePackage(d, vendorId, change.packageId));
    case "links":
      return ok(await saveWorkLinks(d, vendorId, change));
  }
}

/** The pro's change from My profile. Saves, saves and notes, or waits for the founder (see editMode). */
export async function changeProfile(deps: OnboardingDeps & { send?: Senders }, vendorId: string, change: ProfileChange): Promise<ChangeResult> {
  const [v] = await deps.db.select({ state: vendors.onboardingState, removedAt: vendors.removedAt, name: vendors.contactName }).from(vendors).where(eq(vendors.id, vendorId));
  if (!v) return { ok: false, reason: "Your session has ended. Please reload the page." };
  const mode = editMode(v.state, !!v.removedAt);
  if (mode === "locked") return { ok: false, reason: LOCKED_REASON };
  const p = await loadProfile(deps.db, vendorId);
  const checked = checkChange(p, change);
  if (!checked.ok) return checked;
  const c = checked.value;
  const label = changeLabel(c.kind, c.target, c.proposed, c.previous);

  if (mode !== "review") {
    const r = await apply(deps, vendorId, change);
    if (r.ok && mode === "noted") await noteChange(deps, vendorId, v.name, label, false);
    return r;
  }

  const now = deps.clock.now();
  const [open] = await deps.db
    .select({ id: vendorProfileEdits.id, version: vendorProfileEdits.version })
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.vendorId, vendorId), eq(vendorProfileEdits.kind, c.kind), eq(vendorProfileEdits.target, c.target), eq(vendorProfileEdits.state, "PENDING")));
  if (c.kind !== "package_remove" && c.kind !== "links" && same(c.proposed, c.previous)) {
    // Back to what clients see: nothing to check, and an older waiting change goes away.
    if (open) await transition(deps.db, { entity: "profile_edit", id: open.id, to: "WITHDRAWN", actor: "vendor", expectedVersion: open.version, reason: "same as live" });
    return { ok: true, notice: SAME_NOTICE };
  }
  if (open) {
    await deps.db.update(vendorProfileEdits).set({ proposed: c.proposed, previous: c.previous, updatedAt: now }).where(eq(vendorProfileEdits.id, open.id));
  } else {
    await deps.db.insert(vendorProfileEdits).values({ vendorId, kind: c.kind, target: c.target, proposed: c.proposed, previous: c.previous, createdAt: now, updatedAt: now });
  }
  // A new price waiting while the same price's removal waits makes no sense: the newest wins.
  if (c.kind === "package" || c.kind === "package_remove") await dropOther(deps.db, vendorId, c.kind === "package" ? "package_remove" : "package", c.target);
  await noteChange(deps, vendorId, v.name, label, true);
  return { ok: true, waiting: true, notice: WAITING_NOTICE };
}

async function dropOther(db: Database, vendorId: string, kind: ProfileEditKind, target: string) {
  const [o] = await db
    .select({ id: vendorProfileEdits.id, version: vendorProfileEdits.version })
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.vendorId, vendorId), eq(vendorProfileEdits.kind, kind), eq(vendorProfileEdits.target, target), eq(vendorProfileEdits.state, "PENDING")));
  if (o) await transition(db, { entity: "profile_edit", id: o.id, to: "WITHDRAWN", actor: "vendor", expectedVersion: o.version, reason: "replaced by a newer change" });
}

/**
 * One line in the founder's thread per hour of changes ("I changed: About you, Price: Slime party."),
 * and one email to the founder when it starts. The pro's words are data; nothing here acts on them.
 */
async function noteChange(deps: OnboardingDeps & { send?: Senders }, vendorId: string, name: string | null, label: string, waiting: boolean) {
  const now = deps.clock.now();
  const [last] = await deps.db
    .select({ id: vendorReviewNotes.id, kind: vendorReviewNotes.kind, author: vendorReviewNotes.author, at: vendorReviewNotes.createdAt, body: vendorReviewNotes.body })
    .from(vendorReviewNotes)
    .where(eq(vendorReviewNotes.vendorId, vendorId))
    .orderBy(desc(vendorReviewNotes.createdAt))
    .limit(1);
  const tail = waiting ? " Waiting for your check." : "";
  if (last && last.kind === "change" && last.author === "pro" && now.getTime() - last.at.getTime() < 3_600_000) {
    const had = last.body.replace(/^I changed: /, "").replace(/\. Waiting for your check\.$|\.$/, "").split(", ");
    const all = had.includes(label) ? had : [...had, label];
    await deps.db.update(vendorReviewNotes).set({ createdAt: now, body: `I changed: ${all.join(", ")}.${tail}` }).where(eq(vendorReviewNotes.id, last.id));
    return;
  }
  await deps.db.insert(vendorReviewNotes).values({ vendorId, author: "pro", kind: "change", body: `I changed: ${label}.${tail}`, createdAt: now });
  if (deps.send) {
    const who = name ?? "A pro";
    const body = `${who} changed their profile (${label}).${waiting ? " Clients see the old version until you approve it." : ""} Open their profile: ${SITE_URL}/ops/review/${vendorId}`;
    for (const to of opsAlertEmails()) await deps.send.email({ to, template: "pro_changed", subject: `${who} changed their profile`, body });
  }
}

/** The pro takes back a change that's still waiting. */
export async function withdrawChange(deps: Pick<OnboardingDeps, "db">, vendorId: string, editId: string): Promise<ChangeResult> {
  const [e] = await deps.db
    .select({ id: vendorProfileEdits.id, version: vendorProfileEdits.version })
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.id, editId), eq(vendorProfileEdits.vendorId, vendorId), eq(vendorProfileEdits.state, "PENDING")));
  if (!e) return { ok: false, reason: "That change isn't waiting any more." };
  await transition(deps.db, { entity: "profile_edit", id: e.id, to: "WITHDRAWN", actor: "vendor", expectedVersion: e.version, reason: "pro cancelled it" });
  return { ok: true, notice: "Cancelled. Clients still see your profile as it was." };
}

// ---------- reading ----------

export type EditView = { id: string; kind: ProfileEditKind; target: string; label: string; now: string; was: string; at: Date; state: string; note: string | null; decidedAt: Date | null };

function toView(r: typeof vendorProfileEdits.$inferSelect): EditView {
  return {
    id: r.id,
    kind: r.kind,
    target: r.target,
    label: changeLabel(r.kind, r.target, r.proposed, r.previous),
    now: changeWords(r.kind, r.target, r.proposed),
    was: changeWords(r.kind, r.target, r.previous),
    at: r.updatedAt,
    state: r.state,
    note: r.note,
    decidedAt: r.decidedAt,
  };
}

/** Changes still waiting for the founder, oldest first. */
export async function pendingChanges(db: Database, vendorId: string): Promise<EditView[]> {
  const rows = await db
    .select()
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.vendorId, vendorId), eq(vendorProfileEdits.state, "PENDING")))
    .orderBy(vendorProfileEdits.createdAt);
  return rows.map(toView);
}

/** The pro's recent answers from the founder (last 30 days), newest first, so a "not approved" is seen. */
export async function recentDecisions(db: Database, vendorId: string, now: Date): Promise<EditView[]> {
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const rows = await db
    .select()
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.vendorId, vendorId), inArray(vendorProfileEdits.state, ["APPROVED", "DECLINED"]), gte(vendorProfileEdits.decidedAt, since)))
    .orderBy(desc(vendorProfileEdits.decidedAt))
    .limit(20);
  return rows.map(toView);
}

/** How many changes wait per pro, for the founder's board. */
export async function pendingCounts(db: Database): Promise<Map<string, number>> {
  const rows = await db
    .select({ vendorId: vendorProfileEdits.vendorId, n: sql<number>`count(*)::int` })
    .from(vendorProfileEdits)
    .where(eq(vendorProfileEdits.state, "PENDING"))
    .groupBy(vendorProfileEdits.vendorId);
  return new Map(rows.map((r) => [r.vendorId, r.n]));
}

// ---------- the founder decides ----------

/** Rebuilds the change from what was stored, so Approve writes exactly what the founder saw. */
function storedChange(r: typeof vendorProfileEdits.$inferSelect): ProfileChange {
  const v = r.proposed as Record<string, unknown>;
  switch (r.kind) {
    case "field":
      return { kind: "field", field: r.target as ProfileField, value: r.proposed };
    case "specialties":
      return { kind: "specialties", chip: r.target, picked: v.items as string[], wantToTry: v.wantToTry as string[] };
    case "activity_ages":
      return { kind: "activity_ages", activity: r.target, ages: (r.proposed as ActivityAges | null) ?? null };
    case "kids_seating":
      return { kind: "kids_seating", brings: v.brings as boolean, costsMore: v.costsMore as boolean | null, extras: v.extras as Record<string, number> };
    case "package": {
      const { category, ...rest } = v as { category: string } & Record<string, unknown>;
      const input = Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== null)) as unknown as PackageSave;
      return { kind: "package", input: { ...input, category, ...(r.target.startsWith("new:") ? {} : { packageId: r.target }) } };
    }
    case "package_remove":
      return { kind: "package_remove", packageId: r.target };
    case "links": {
      const add = (v.add as { kind: string; url: string }[]) ?? [];
      return { kind: "links", ...Object.fromEntries(add.map((l) => [l.kind, l.url])) };
    }
  }
}

class ApplyFailed extends Error {}

export type DecideResult = { ok: true } | { ok: false; reason: string };

/**
 * Approve writes the change and moves it to APPROVED in one transaction (nothing half-done if either
 * fails); Not approved keeps the live profile and tells the pro why, in the founder's words.
 */
export async function decideChange(
  deps: OnboardingDeps,
  input: { vendorId: string; editId: string; approve: boolean; note?: string; actor: string },
): Promise<DecideResult> {
  const [r] = await deps.db
    .select()
    .from(vendorProfileEdits)
    .where(and(eq(vendorProfileEdits.id, input.editId), eq(vendorProfileEdits.vendorId, input.vendorId)));
  if (!r || r.state !== "PENDING") return { ok: false, reason: "That change isn't waiting any more. The pro may have changed or cancelled it." };
  const note = (input.note ?? "").trim().slice(0, 1000) || null;
  if (!input.approve && !note) return { ok: false, reason: "Add a short note so the pro knows why." };
  const now = deps.clock.now();
  const label = changeLabel(r.kind, r.target, r.proposed, r.previous);
  try {
    await deps.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await transition(db, {
        entity: "profile_edit",
        id: r.id,
        to: input.approve ? "APPROVED" : "DECLINED",
        actor: "founder",
        expectedVersion: r.version,
        reason: note ?? (input.approve ? "approved" : "declined"),
        set: { decidedAt: now, decidedBy: input.actor, note },
      });
      if (input.approve) {
        const done = await apply({ ...deps, db }, input.vendorId, storedChange(r));
        if (!done.ok) throw new ApplyFailed(done.reason);
      }
      const body = input.approve ? `Your change is live: ${label}.${note ? ` ${note}` : ""}` : `Your change wasn't approved: ${label}. ${note}`;
      await db.insert(vendorReviewNotes).values({ vendorId: input.vendorId, author: "founder", authorEmail: input.actor, kind: "change_decided", body, createdAt: now });
    });
  } catch (err) {
    if (err instanceof ApplyFailed) return { ok: false, reason: `That change can't go live as it is: ${err.message}` };
    throw err;
  }
  return { ok: true };
}
