// When a pro may change their photos, and what to tell them if a removal leaves too few
// (flow 05 "Your photos", decisions 2026-12-08). Code decides; the screens and Mia only show it.
import type { Config } from "@/config";

/** Signing up, waiting for review, asked for more, and live. Not mid-check, declined or removed. */
export const PHOTO_EDIT_STATES = ["STARTED", "PROFILE_DRAFT", "TERMS_ACCEPTED", "NEEDS_INFO", "IN_REVIEW", "APPROVED", "ACTIVE"] as const;
/** Sent for review: the founder is looking, so a change is noted in their thread. */
export const IN_REVIEW_STATES = ["NEEDS_INFO", "IN_REVIEW"] as const;
/** Live: a new photo waits for the founder's check before clients see it. */
export const LIVE_STATES = ["APPROVED", "ACTIVE"] as const;

const has = (list: readonly string[], state: string) => list.includes(state);

export const canEditPhotos = (state: string, removed = false) => !removed && has(PHOTO_EDIT_STATES, state);
export const isInReview = (state: string) => has(IN_REVIEW_STATES, state);
export const isLive = (state: string) => has(LIVE_STATES, state);

const photos = (n: number) => (n === 0 ? "no photos" : n === 1 ? "1 photo" : `${n} photos`);

/**
 * After a removal: a plain note when they're now under the minimum. A page of their work online counts
 * instead of photos, so with a link there's nothing to say. Submitting stays blocked by the P0 check.
 */
export function photoShortfallNote(input: { state: string; count: number; hasLink: boolean }, cfg: Config): string | null {
  const min = cfg.vendor_p0.min_work_photos_alpha;
  if (input.hasLink || input.count >= min) return null;
  const need = min - input.count;
  const left = `That leaves ${photos(input.count)}.`;
  if (isLive(input.state)) return `${left} Please add ${need} more soon, so clients can see your work.`;
  if (isInReview(input.state)) return `${left} The team needs at least ${min} to finish your review, so please add ${need} more.`;
  return `${left} Please add ${need} more before you submit.`;
}

/** What a live pro sees after adding a photo. */
export const LIVE_ADD_NOTE = "Thanks. The MastiPop team will take a quick look before clients see it.";
