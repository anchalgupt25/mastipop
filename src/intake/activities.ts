// Activity ideas for flow 02 step 6c (founder, Nov 12): 3 from config/activities.json for the
// child's age and the occasion. The first is tied to the theme or what the child loves (when one
// fits); the other two are popular general activities. The parent ranks them 1-2-3 so the team can
// try the second choice if no vendor is free for the first.
import raw from "../../config/activities.json";
import { words } from "./themes";

interface Activity {
  id: string;
  name: string;
  description: string;
  ages: [number, number];
  themeable: boolean;
  themes: string[];
  tags: string[];
  occasions: string[];
  general: boolean;
}

export interface ActivityIdea {
  id: string;
  name: string;
  description: string;
  themeable: boolean;
  /** "theme": tied to the theme or the child's interests; "general": a popular all-rounder. */
  fit: "theme" | "general";
}

const ACTIVITIES = (raw as unknown as { activities: Activity[] }).activities;

export function activityNames(): string[] {
  return ACTIVITIES.map((a) => a.name);
}

export function suggestActivities(input: { theme?: string; loves: string[]; age?: number; occasion: "birthday" | "baby_shower" | "other" }): ActivityIdea[] {
  const occasion = input.occasion === "baby_shower" ? "baby_shower" : "birthday";
  const fits = ACTIVITIES.filter(
    (a) => a.occasions.includes(occasion) && (input.age === undefined || (input.age >= a.ages[0] && input.age <= a.ages[1])),
  );
  const theme = (input.theme ?? "").trim().toLowerCase();
  const love = new Set([...input.loves, input.theme ?? ""].flatMap(words));
  const score = (a: Activity) =>
    (theme && a.themes.some((t) => t.toLowerCase() === theme) ? 3 : 0) + new Set(a.tags.flatMap(words).filter((w) => love.has(w))).size;

  const best = fits.map((a, i) => ({ a, i, s: score(a) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s || x.i - y.i)[0]?.a;
  const out: ActivityIdea[] = [];
  const add = (a: Activity, fit: ActivityIdea["fit"]) => out.push({ id: a.id, name: a.name, description: a.description, themeable: a.themeable, fit });
  if (best) add(best, "theme");
  for (const a of [...fits.filter((x) => x.general), ...fits.filter((x) => !x.general)]) {
    if (out.length >= 3) break;
    if (!out.some((o) => o.id === a.id)) add(a, "general");
  }
  return out;
}
