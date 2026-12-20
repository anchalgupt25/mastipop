// The host's package (flow 03): built once from the confirmed brief, then a new version for every
// change the host makes. Code decides every pro and price; Mia only talks about it.
import { eq } from "drizzle-orm";
import type { Config } from "@/config";
import type { Database } from "@/db";
import { bookings } from "@/db/schema";
import type { Brief, Category } from "@/intake/fields";
import { logFunnel } from "@/intake/funnel";
import { buildPackage, chooseSize, setAddOn, swapOption, type BuildResult, type BuiltPackage, type LineSize } from "@/package/build";
import { busyVendorIds, latestSnapshot, loadOffers, saveSnapshot, type Snapshot } from "@/package/store";
import type { Senders } from "@/adapters";
import { startReview } from "./package-review";
import { startQuoteRound, type QuoteDeps } from "./quotes";
import { transition } from "@/state/transition";
import { localDate, type Clock } from "@/time";

export interface PackageDeps {
  db: Database;
  clock: Clock;
  config: Config;
  /** Needed when the founder reviews packages first (config.package_review.enabled): alerts go out. */
  send?: Senders;
  /** Mia and the family's pictures for the quote round (flow 10); without them code's rule matches setups. */
  quoteMia?: Pick<QuoteDeps, "model" | "media">;
}

/** Made-up sample pros (seed only) are never offered on the production site. */
export const sampleProsAllowed = (env: Record<string, string | undefined> = process.env) => env.VERCEL_ENV !== "production";

export type PackageResult = { status: "ok"; snapshot: Snapshot } | { status: "in_review"; dueAt: Date | null } | Exclude<BuildResult, { status: "ok" }>;

/** The host's current package, built on first open. Opening it moves the booking to PACKAGE_SHOWN. */
export async function openPackage(deps: PackageDeps, input: { bookingId: string; sessionId: string; hostId?: string | null }): Promise<PackageResult> {
  const { db } = deps;
  const [b] = await db.select({ brief: bookings.brief, state: bookings.state, version: bookings.version, timeOfDay: bookings.timeOfDay, reviewDueAt: bookings.reviewDueAt }).from(bookings).where(eq(bookings.id, input.bookingId));
  if (!b) throw new Error("booking not found");
  // The founder is still checking Mia's pick: the parent waits (decisions 2026-12-10).
  if (b.state === "PACKAGE_REVIEW") return { status: "in_review", dueAt: b.reviewDueAt };
  const existing = await latestSnapshot(db, input.bookingId);
  if (existing) return { status: "ok", snapshot: existing };

  const brief = b.brief as Brief;
  const offers = await loadOffers(db, { includeSample: sampleProsAllowed() });
  const busy = await busyVendorIds(db, { date: brief.date, timeOfDay: b.timeOfDay, bookingId: input.bookingId });
  const built = buildPackage(brief, offers, { today: localDate(deps.clock.now(), deps.config), config: deps.config, busyVendorIds: busy });
  if (built.status !== "ok") return built;

  if (deps.config.package_review.enabled && b.state === "INTAKE") {
    if (!deps.send) throw new Error("package review needs senders");
    const { dueAt } = await startReview({ ...deps, send: deps.send }, { bookingId: input.bookingId, version: b.version, built });
    // Flow 10: pros quote on the family's pictures while the founder reviews.
    await startQuoteRound({ ...deps, send: deps.send, includeSample: sampleProsAllowed(), ...deps.quoteMia }, input.bookingId);
    await logFunnel(db, { sessionId: input.sessionId, bookingId: input.bookingId, hostId: input.hostId ?? undefined, event: "package_review_wait", props: { count: built.lines.length }, source: "server", at: deps.clock.now() });
    return { status: "in_review", dueAt };
  }

  await saveSnapshot(db, input.bookingId, built, 1);
  if (b.state === "INTAKE") {
    await transition(db, { entity: "booking", id: input.bookingId, to: "PACKAGE_SHOWN", actor: "host", expectedVersion: b.version, reason: "package shown", payload: { total_cents: built.totalCents } });
  }
  await logFunnel(db, { sessionId: input.sessionId, bookingId: input.bookingId, hostId: input.hostId ?? undefined, event: "package_view", props: { count: built.lines.length }, source: "server", at: deps.clock.now() });
  const snapshot = await latestSnapshot(db, input.bookingId);
  return { status: "ok", snapshot: snapshot! };
}

/** The host picks another option for one line. Rejected if the package changed since they opened it. */
export async function chooseOption(
  deps: PackageDeps,
  input: { bookingId: string; sessionId: string; area: Category; pkgId: string; expectedVersion: number },
): Promise<{ ok: true; snapshot: Snapshot } | { ok: false; reason: string; snapshot: Snapshot | null }> {
  const current = await latestSnapshot(deps.db, input.bookingId);
  if (!current) return { ok: false, reason: "There's no package yet.", snapshot: null };
  const [b] = await deps.db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, input.bookingId));
  if (b?.state !== "PACKAGE_SHOWN") return { ok: false, reason: "Your date is held, so your package is set. Ask Mia if you'd like a change.", snapshot: current };
  if (current.version !== input.expectedVersion) return { ok: false, reason: "Your package changed in another window, so here's the latest.", snapshot: current };
  if (!current.options[input.area]?.some((o) => o.pkgId === input.pkgId)) return { ok: false, reason: "That option isn't available any more.", snapshot: current };
  const next = swapOption(current, input.area, input.pkgId, deps.config);
  try {
    await saveSnapshot(deps.db, input.bookingId, next, current.version + 1);
  } catch {
    return { ok: false, reason: "Your package changed in another window, so here's the latest.", snapshot: await latestSnapshot(deps.db, input.bookingId) };
  }
  await logFunnel(deps.db, { sessionId: input.sessionId, bookingId: input.bookingId, event: "addon_toggle", props: { kind: input.area }, source: "server", at: deps.clock.now() });
  return { ok: true, snapshot: (await latestSnapshot(deps.db, input.bookingId))! };
}

type HostChange = { ok: true; snapshot: Snapshot } | { ok: false; reason: string; snapshot: Snapshot | null };

/** One host change to the draft package: only before the hold, only on the version they saw. */
async function hostChange(deps: PackageDeps, input: { bookingId: string; expectedVersion: number }, change: (s: Snapshot) => BuiltPackage | string): Promise<HostChange> {
  const current = await latestSnapshot(deps.db, input.bookingId);
  if (!current) return { ok: false, reason: "There's no package yet.", snapshot: null };
  const [b] = await deps.db.select({ state: bookings.state }).from(bookings).where(eq(bookings.id, input.bookingId));
  if (b?.state !== "PACKAGE_SHOWN") return { ok: false, reason: "Your date is held, so your package is set. Ask Mia if you'd like a change.", snapshot: current };
  if (current.version !== input.expectedVersion) return { ok: false, reason: "Your package changed in another window, so here's the latest.", snapshot: current };
  const next = change(current);
  if (typeof next === "string") return { ok: false, reason: next, snapshot: current };
  try {
    await saveSnapshot(deps.db, input.bookingId, next, current.version + 1);
  } catch {
    return { ok: false, reason: "Your package changed in another window, so here's the latest.", snapshot: await latestSnapshot(deps.db, input.bookingId) };
  }
  return { ok: true, snapshot: (await latestSnapshot(deps.db, input.bookingId))! };
}

/** Flow 10: the family picks a decor size (backdrop only, or with the welcome board and arch). */
export async function pickSize(deps: PackageDeps, input: { bookingId: string; sessionId: string; area: Category; size: LineSize["key"]; expectedVersion: number }): Promise<HostChange> {
  const r = await hostChange(deps, input, (s) => (s.lines.find((l) => l.area === input.area)?.sizes?.some((x) => x.key === input.size) ? chooseSize(s, input.area, input.size, deps.config) : "That size isn't available any more."));
  if (r.ok) await logFunnel(deps.db, { sessionId: input.sessionId, bookingId: input.bookingId, event: "decor_size_pick", props: { choice: input.size === "full_cents" ? "backdrop_plus" : "backdrop" }, source: "server", at: deps.clock.now() });
  return r;
}

/** Flow 10: switch an add-on (photography) on or off. */
export async function toggleAddOn(deps: PackageDeps, input: { bookingId: string; sessionId: string; area: Category; on: boolean; expectedVersion: number }): Promise<HostChange> {
  const r = await hostChange(deps, input, (s) => (s.addOns?.some((a) => a.area === input.area) ? setAddOn(s, input.area, input.on, deps.config) : "That isn't available any more."));
  if (r.ok) await logFunnel(deps.db, { sessionId: input.sessionId, bookingId: input.bookingId, event: "photography_addon_toggle", props: { kind: input.area, choice: input.on ? "on" : "off" }, source: "server", at: deps.clock.now() });
  return r;
}
