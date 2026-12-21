// How each area of expertise is priced (flow 05 step 6). Pros don't all sell "packages": an activity
// host charges per kid or for a group, a photographer by the hour, a return-gift maker per gift. The
// rows saved are the same rate-card shape for everyone (business-rules §1.3); only the words and the
// price rules offered change with the area.
import type { Config } from "@/config";
import type { PriceRuleName } from "./rate-card";

export interface AreaPricing {
  /** What one priced item is called: "setup", "activity", "coverage option". */
  noun: string;
  /** "a setup", "an activity". */
  withArticle: string;
  nameLabel: string;
  namePlaceholder: string;
  includesPlaceholder: string;
  /** Price rules that make sense here, the usual one first. */
  rules: PriceRuleName[];
  /** Words for each rule in this area. */
  ruleLabels: Partial<Record<PriceRuleName, string>>;
  /** Show "up to how many kids" on a flat price. */
  kidsCap: boolean;
  /** Step 6's question when nothing is priced yet in this area. */
  question: string;
}

const KID_RULES: Partial<Record<PriceRuleName, string>> = {
  flat: "One price",
  tiered: "A price for a group, then per extra kid",
  per_head: "Price per kid",
  hourly: "Per hour",
};

export const AREA_PRICING: Record<string, AreaPricing> = {
  decor: {
    noun: "setup",
    withArticle: "a setup",
    nameLabel: "What the setup is",
    namePlaceholder: "Balloon garland and name sign",
    includesPlaceholder: "8 ft garland, name board, 2 balloon bouquets",
    rules: ["flat"],
    ruleLabels: { flat: "One price for the setup" },
    kidsCap: false,
    question:
      "Let's talk prices, on your terms. What does one of your setups usually cost, say a balloon garland with a name sign? Add as many setups as you like, and a rough number is fine for now.",
  },
  activities: {
    noun: "activity",
    withArticle: "an activity",
    nameLabel: "Activity",
    namePlaceholder: "Slime station",
    includesPlaceholder: "All materials, a take-home jar for each kid",
    rules: ["tiered", "per_head", "hourly", "flat"],
    ruleLabels: KID_RULES,
    kidsCap: true,
    question:
      "Let's talk prices, on your terms. How do you charge for an activity, like a slime station or face painting? Some pros charge per kid, some a price for a group, some by the hour. A rough number is fine for now.",
  },
  photography: {
    noun: "coverage option",
    withArticle: "a coverage option",
    nameLabel: "What you cover",
    namePlaceholder: "Party photos, 2 hours",
    includesPlaceholder: "Edited photos in a week, online gallery",
    rules: ["hourly", "flat"],
    ruleLabels: { hourly: "Per hour", flat: "One price for the event" },
    kidsCap: false,
    question: "Let's talk prices, on your terms. What do you charge for photos or video at a party, by the hour or for the event? A rough number is fine for now.",
  },
  cakes: {
    noun: "cake or dessert",
    withArticle: "a cake or dessert",
    nameLabel: "Cake or dessert",
    namePlaceholder: "Two-tier theme cake",
    includesPlaceholder: "Serves about 30, eggless on request",
    rules: ["flat"],
    ruleLabels: { flat: "One price" },
    kidsCap: false,
    question: "Let's talk prices, on your terms. What does a cake or dessert table usually cost with you, say a two-tier theme cake? A rough number is fine for now.",
  },
  return_gifts: {
    noun: "return gift",
    withArticle: "a return gift",
    nameLabel: "Return gift",
    namePlaceholder: "Theme gift bag",
    includesPlaceholder: "Name tag, 4 small toys, a thank-you card",
    rules: ["per_head", "flat"],
    ruleLabels: { per_head: "Price per gift", flat: "One price for the lot" },
    kidsCap: false,
    question: "Let's talk prices, on your terms. What does one of your return gifts usually cost, per gift? A rough number is fine for now.",
  },
  rentals: {
    noun: "rental",
    withArticle: "a rental",
    nameLabel: "What you rent",
    namePlaceholder: "13 ft bounce house",
    includesPlaceholder: "Delivery, setup and pickup",
    rules: ["flat", "hourly"],
    ruleLabels: { flat: "One price for the party", hourly: "Per hour" },
    kidsCap: false,
    question: "Let's talk prices, on your terms. What do your rentals usually cost for a party, like a bounce house or tables and chairs? A rough number is fine for now.",
  },
  makeup: {
    noun: "makeup option",
    withArticle: "a makeup option",
    nameLabel: "What you offer",
    namePlaceholder: "Party makeup",
    includesPlaceholder: "Lashes, touch-up kit, saree draping",
    rules: ["per_head", "flat", "hourly"],
    ruleLabels: { per_head: "Price per person", flat: "One price for a package", hourly: "Per hour" },
    kidsCap: false,
    question:
      "Let's talk prices, on your terms. Clients come to your place for makeup before the party. What do you usually charge, per person or for a package, like mom plus two? A rough number is fine for now.",
  },
  hair: {
    noun: "hair option",
    withArticle: "a hair option",
    nameLabel: "What you offer",
    namePlaceholder: "Party hairstyle",
    includesPlaceholder: "Blow-dry, curls and fresh flowers",
    rules: ["per_head", "flat", "hourly"],
    ruleLabels: { per_head: "Price per person", flat: "One price for a package", hourly: "Per hour" },
    kidsCap: false,
    question:
      "Let's talk prices, on your terms. Clients come to your place for their hair before the party. What do you usually charge, per person or for a package? A rough number is fine for now.",
  },
};

const GENERIC: AreaPricing = {
  noun: "service",
  withArticle: "a service",
  nameLabel: "What you offer",
  namePlaceholder: "",
  includesPlaceholder: "",
  rules: ["flat", "tiered", "per_head", "hourly"],
  ruleLabels: KID_RULES,
  kidsCap: true,
  question: "Let's talk prices, on your terms. What do you usually charge for what you do at a party? A rough number is fine for now.",
};

export function pricingFor(area: string): AreaPricing {
  return AREA_PRICING[area] ?? GENERIC;
}

/** The first area the pro works in that has nothing priced yet, so step 6 walks them through each one. */
export function nextUnpricedArea(areas: string[], priced: string[]): string | null {
  return areas.find((a) => !priced.includes(a)) ?? null;
}

/** Most prices a pro can list (config): more when they do rentals, who often rent many things. */
export function maxPackages(categories: string[], cfg: Config): number {
  return categories.includes("rentals") ? cfg.vendor_onboarding.max_packages_with_rentals : cfg.vendor_onboarding.max_packages;
}
