// Code decides the next question (flow 02 step order). Mia only phrases it.
import type { Brief, Field } from "./fields";

export type StepId = "1" | "1a" | "1b" | "1c" | "1d" | "2" | "2b" | "3" | "4" | "4a" | "5" | "6" | "6b" | "6c" | "6a" | "6d" | "7" | "8" | "10" | "11" | "12" | "13";

export type Widget =
  | "venue_status_chips"
  | "venue_address"
  | "venue_search_form"
  | "venue_cards"
  | "occasion_date_time"
  | "early_save"
  | "guest_counters"
  | "theme_chips"
  | "theme_ideas"
  | "free_text"
  | "priorities"
  | "cake"
  | "activity_ideas"
  | "return_gifts"
  | "glam"
  | "budget"
  | "kids_ages"
  | "details"
  | "people"
  | "summary";

export interface Step {
  id: StepId;
  fields: (Field | "early_save")[];
  widget: Widget;
  /** Step 5 asks the child's interests, or the parents' ideas for babies and baby showers. */
  audience?: "child" | "parents";
  /** The flow 02 sample question; Mia rephrases it in her own words. */
  question: string;
}

export interface StepContext {
  hasEmail: boolean;
  earlySaveDone: boolean;
}

const has = (b: Brief, f: Field | string) =>
  (b as Record<string, unknown>)[f] !== undefined || (b.skipped ?? []).includes(f);

export function nextStep(b: Brief, ctx: StepContext): Step {
  if (!has(b, "venue_status")) return { id: "1", fields: ["venue_status"], widget: "venue_status_chips", question: "Is your venue booked?" };

  if (b.venue_status === "booked") {
    if (!has(b, "venue")) return { id: "1a", fields: ["venue"], widget: "venue_address", question: "Lovely. Where is it?" };
  } else {
    const search = ["zip", "occasion", "date", "time_of_day", "venue_prefs"] as const;
    if (search.some((f) => !has(b, f))) {
      return {
        id: "1b",
        fields: [...search],
        widget: "venue_search_form",
        question: "Let's find you a few options. What's your ZIP, what are we celebrating, and when?",
      };
    }
    if (!b.venue_options_shown && !has(b, "venue_options")) {
      return { id: "1c", fields: [], widget: "venue_cards", question: "Here are a few places near you. Book the one you like on your own, and tell me which you chose." };
    }
    if (b.venue_status === "pending" && !has(b, "venue_pick")) {
      return {
        id: "1d",
        fields: ["venue_pick"],
        widget: "venue_cards",
        question: "While you decide, pick the one you picture celebrating at, so I can start imagining the party.",
      };
    }
  }

  if (!has(b, "occasion") || !has(b, "date") || !has(b, "time_of_day")) {
    return { id: "2", fields: ["occasion", "date", "time_of_day"], widget: "occasion_date_time", question: "What are we celebrating, and when?" };
  }

  if (!ctx.hasEmail && !ctx.earlySaveDone && b.occasion && b.date) {
    return { id: "2b", fields: ["early_save"], widget: "early_save", question: "Want me to email you a link so you can pick this up later?" };
  }

  if (!has(b, "kids") || !has(b, "adults")) {
    return { id: "3", fields: ["kids", "adults"], widget: "guest_counters", question: "Roughly how many kids and adults?" };
  }

  if (!has(b, "theme")) {
    if (b.wants_theme_ideas) {
      // A baby shower has no birthday child to ask about: show shower themes straight away.
      if (b.occasion === "baby_shower") {
        return { id: "4a", fields: ["theme"], widget: "theme_ideas", question: "Here are a few baby shower themes. Pick the one you like, or tell me your own idea." };
      }
      return { id: "4a", fields: ["child", "theme"], widget: "theme_ideas", question: "Tell me a little about the birthday child, and I'll suggest a few themes." };
    }
    return { id: "4", fields: ["theme", "wants_theme_ideas"], widget: "theme_chips", question: "Do you have a theme in mind, or would you like ideas?" };
  }

  if (!has(b, "ideas") && !has(b, "loves")) {
    const parents = b.occasion === "baby_shower" || (b.child?.age_turning !== undefined && b.child.age_turning <= 2);
    return parents
      ? { id: "5", fields: ["ideas"], widget: "free_text", audience: "parents", question: "What are you in the mood for? Tell me anything you already have in mind." }
      : { id: "5", fields: ["loves", "ideas"], widget: "free_text", audience: "child", question: `What's ${b.child?.names?.[0] ?? "your child"} into right now?` };
  }

  if (!has(b, "priorities")) {
    return { id: "6", fields: ["priorities"], widget: "priorities", question: "What matters most to you? Must have, nice to have, or not needed." };
  }

  const wanted = (c: "cake" | "activities") => ["must_have", "nice_to_have"].includes(b.priorities?.[c]?.wish ?? "");
  if (wanted("cake") && !has(b, "cake")) {
    return { id: "6b", fields: ["cake"], widget: "cake", question: "Let's talk cake. A theme cake, a simple cake, cupcakes, or are you getting your own?" };
  }
  if (wanted("activities") && !has(b, "activities")) {
    return {
      id: "6c",
      fields: ["activities"],
      widget: "activity_ideas",
      question: "Here are a few activity ideas. Tap them in the order you like best, so I can line up your first choice and have a backup.",
    };
  }

  if (!has(b, "return_gifts") && b.priorities?.return_gifts?.wish !== "dont_want") {
    return { id: "6a", fields: ["return_gifts"], widget: "return_gifts", question: "Return gifts: theme-based, something generic, or will you buy them?" };
  }

  if (!has(b, "glam")) {
    return {
      id: "6d",
      fields: ["glam"],
      widget: "glam",
      question:
        b.occasion === "baby_shower"
          ? "Would the mom-to-be or anyone else like party makeup or hair done? It's done at the pro's place in their city, before the party."
          : "Would you or anyone else like party makeup or hair done? It's done at the pro's place in their city, before the party.",
    };
  }

  if (!has(b, "budget_cents") || !has(b, "budget_firm")) {
    return { id: "7", fields: ["budget_cents", "budget_firm"], widget: "budget", question: "What budget feels comfortable, not counting venue and food? Is that firm, or flexible if something is worth it?" };
  }

  if (b.occasion !== "baby_shower" && !has(b, "kids_ages")) {
    return { id: "8", fields: ["kids_ages"], widget: "kids_ages", question: "What ages are the kids?" };
  }

  if (!has(b, "what_kids_remember")) {
    return {
      id: "10",
      fields: ["what_kids_remember"],
      widget: "free_text",
      question: b.occasion === "baby_shower" ? "What should your guests remember?" : "What should the kids remember?",
    };
  }

  if (!has(b, "details")) {
    return { id: "11", fields: ["details"], widget: "details", question: "Anything else I should know? Cake allergies, cultural touches, when your caterer arrives, or no-gos." };
  }

  if (!has(b, "people")) {
    return { id: "12", fields: ["people"], widget: "people", question: "Is anyone else deciding with you? I can share the plan with them." };
  }

  return { id: "13", fields: [], widget: "summary", question: "Here's everything I have. I'll create a draft package you can customise further." };
}
