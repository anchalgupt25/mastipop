// suggest_themes: up to 5 themes from config/themes.json that fit the occasion and age,
// ranked by what the child loves; exactly one is marked as Mia's pick.
import raw from "../../config/themes.json";

interface Theme {
  name: string;
  for: (string | number)[];
}

const THEMES: Theme[] = (raw as { themes: Theme[] }).themes;
const MAX = 5;

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => w.replace(/s$/, ""));

export function suggestThemes(input: { occasion: "birthday" | "baby_shower" | "other"; age?: number; loves: string[] }) {
  const fits = THEMES.filter((t) =>
    input.occasion === "baby_shower" ? t.for.includes("baby_shower") : input.age === undefined ? t.for.some((x) => typeof x === "number") : t.for.includes(input.age),
  );
  const love = new Set(input.loves.flatMap(words));
  const scored = fits
    .map((t, i) => ({ t, i, score: words(t.name).filter((w) => love.has(w)).length }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX);
  return scored.map((s, i) => ({ name: s.t.name, recommended: i === 0 }));
}
