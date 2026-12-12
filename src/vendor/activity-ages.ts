// Ages per activity (flow 05 step 1d, founder 2026-12-11): the youngest age each activity is safe for,
// and the ages it suits best, so we know what's right for a 2-year-old versus a 5-year-old.
// Code checks every range; the screens are taps and Mia only asks and says it back.
import { specialtyLabel } from "./categories";

/** Ages are whole years. 0 means "Under 1"; 12 means "12+". */
export const AGE_FLOOR = 0;
export const AGE_CAP = 12;
export const AGE_STEPS = Array.from({ length: AGE_CAP - AGE_FLOOR + 1 }, (_, i) => AGE_FLOOR + i);

export interface ActivityAges {
  safeMin: number;
  bestMin: number;
  bestMax: number;
}

/** Per activity key (a SPECIALTIES id or their own words): their ages, or null when they skipped it. */
export type ActivityAgesMap = Record<string, ActivityAges | null>;

export function ageLabel(n: number): string {
  if (n <= AGE_FLOOR) return "Under 1";
  if (n >= AGE_CAP) return "12+";
  return String(n);
}

const isAge = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= AGE_FLOOR && n <= AGE_CAP;

export function checkActivityAges(input: unknown): { ok: true; value: ActivityAges } | { ok: false; reason: string } {
  const a = (input ?? {}) as Record<string, unknown>;
  if (!isAge(a.safeMin) || !isAge(a.bestMin) || !isAge(a.bestMax)) {
    return { ok: false, reason: "Pick an age from under 1 to 12+ for each one." };
  }
  if (a.bestMin < a.safeMin) return { ok: false, reason: "The best ages can't start below the youngest safe age." };
  if (a.bestMax < a.bestMin) return { ok: false, reason: "The best ages need to end at or after where they start." };
  return { ok: true, value: { safeMin: a.safeMin, bestMin: a.bestMin, bestMax: a.bestMax } };
}

/** What the steppers do as they tap: keep each value in range and the best range at or above the safe age. */
export function clampRange(a: ActivityAges): ActivityAges {
  const c = (n: number) => Math.min(AGE_CAP, Math.max(AGE_FLOOR, Math.round(n)));
  const safeMin = c(a.safeMin);
  const bestMin = Math.max(safeMin, c(a.bestMin));
  const bestMax = Math.max(bestMin, c(a.bestMax));
  return { safeMin, bestMin, bestMax };
}

export function describeAges(a: ActivityAges): string {
  const safe = a.safeMin <= AGE_FLOOR ? "under 1" : ageLabel(a.safeMin);
  const best =
    a.bestMin === a.bestMax
      ? a.bestMin >= AGE_CAP
        ? "12+"
        : `age ${ageLabel(a.bestMin).toLowerCase()}`
      : `${ageLabel(a.bestMin).toLowerCase()} to ${ageLabel(a.bestMax)}`;
  return `Safe from ${safe}. Best for ${best}.`;
}

/** The activities they run (not ones they'd only love to try), in the order they gave them. */
export function activitiesToAge(p: { categories: string[]; specialties: Record<string, string[]> }): { key: string; label: string }[] {
  if (!p.categories.includes("activities")) return [];
  return (p.specialties.activities ?? []).map((key) => ({ key, label: specialtyLabel("activities", key) }));
}

export function nextActivityForAges(p: { categories: string[]; specialties: Record<string, string[]>; activityAges: ActivityAgesMap }) {
  return activitiesToAge(p).find((a) => !(a.key in p.activityAges)) ?? null;
}

/** Said warmly to pros who run several activities; never blocks them. */
export function agesNudge(count: number): string | null {
  if (count < 2) return null;
  return "An age range for each activity helps us know what's right for a 2-year-old versus a 5-year-old.";
}

/** Stored shape (snake_case jsonb on vendor_services.activity_ages) ↔ the app's shape. */
export type StoredAges = Record<string, { safe_min: number; best_min: number; best_max: number } | null>;
export const toStored = (a: ActivityAges | null) => (a ? { safe_min: a.safeMin, best_min: a.bestMin, best_max: a.bestMax } : null);
export function fromStored(s: StoredAges | null | undefined): ActivityAgesMap {
  return Object.fromEntries(Object.entries(s ?? {}).map(([k, v]) => [k, v ? { safeMin: v.safe_min, bestMin: v.best_min, bestMax: v.best_max } : null]));
}
