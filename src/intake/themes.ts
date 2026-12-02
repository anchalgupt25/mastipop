// suggest_themes: up to 5 themes from config/themes.json that fit the occasion and age, ranked by
// how well the theme's name and tags match what the child loves. Matched themes come first and
// the best match is Mia's pick. If nothing on the list matches, popular themes for the age are
// shown with no pick, so Mia never presents an unrelated theme as a fit.
import raw from "../../config/themes.json";

interface Theme {
  name: string;
  for: (string | number)[];
  tags?: string[];
}

export interface ThemeIdea {
  name: string;
  recommended: boolean;
  /** True when the theme matches something the child loves. */
  matched: boolean;
}

const THEMES: Theme[] = (raw as { themes: Theme[] }).themes;
const MAX = 5;

// Rough stemming so "dancing", "dance" and "dances" meet: stories→story, then drop -s, -ing and a final -e.
const stem = (w: string) => w.replace(/ies$/, "y").replace(/s$/, "").replace(/ing$/, "").replace(/e$/, "");
/** Lower-case, accent-free, roughly stemmed words, for matching interests to themes and activities. */
export const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map(stem)
    .filter((w) => w.length > 2);

export function suggestThemes(input: { occasion: "birthday" | "baby_shower" | "other"; age?: number; loves: string[] }): ThemeIdea[] {
  const fits = THEMES.filter((t) =>
    input.occasion === "baby_shower" ? t.for.includes("baby_shower") : input.age === undefined ? t.for.some((x) => typeof x === "number") : t.for.includes(input.age),
  );
  const love = new Set(input.loves.flatMap(words));
  const scored = fits
    .map((t, i) => {
      const nameHits = words(t.name).filter((w) => love.has(w)).length;
      const tagHits = new Set((t.tags ?? []).flatMap(words).filter((w) => love.has(w))).size;
      return { t, i, score: nameHits * 2 + tagHits };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX);
  const anyMatch = scored.some((s) => s.score > 0);
  return scored.map((s, i) => ({ name: s.t.name, recommended: anyMatch && i === 0, matched: s.score > 0 }));
}
