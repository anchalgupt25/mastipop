// The founder's tags on a pro, per category (decisions 2026-12-10). Stored as "type:word" on
// vendor_services.tags. Style and best-for tags help the builder match a party (§1.4 rule 5); price
// and working-note tags are for the founder only. None of them is ever shown to hosts or pros.

export const TAG_TYPES = [
  { id: "style", label: "Style", suggested: ["pastel", "balloon-heavy", "floral", "minimal", "Indian traditional", "character theme", "boho", "luxe"] },
  { id: "price", label: "Price tier", suggested: ["budget", "mid", "premium"] },
  { id: "best_for", label: "Best for", suggested: ["baby shower", "1st birthday", "toddlers", "big kids", "large parties", "small homes"] },
  { id: "note", label: "Working notes", suggested: ["on time", "easy to work with", "great with kids", "slow to reply", "upsell risk"] },
] as const;

export type TagType = (typeof TAG_TYPES)[number]["id"];

const TYPE_IDS = TAG_TYPES.map((t) => t.id) as readonly string[];
const MAX_TAGS = 30;

/** Keep only well-formed "type:word" tags: a known type, a short word, no duplicates (case ignored). */
export function cleanTags(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const i = raw.indexOf(":");
    if (i < 1) continue;
    const type = raw.slice(0, i).trim();
    const word = raw
      .slice(i + 1)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);
    if (!TYPE_IDS.includes(type) || !word) continue;
    const key = `${type}:${word.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`${type}:${word}`);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** "style:pastel" → { type: "style", word: "pastel" }. */
export function splitTag(tag: string): { type: string; word: string } {
  const i = tag.indexOf(":");
  return { type: tag.slice(0, i), word: tag.slice(i + 1) };
}

export const LEVEL_LABEL: Record<string, string> = { premium: "Premium", standard: "Standard", budget: "Budget", trial: "Trial" };

/** Reasons the founder can tap when changing a pick in a package review. Free text goes in the note. */
export const DECISION_REASONS = ["Better style fit", "Better quality", "Better price", "More reliable", "Closer to the venue", "Spread the work", "Pro is busy", "Pro asked for a break", "Host's request"] as const;
