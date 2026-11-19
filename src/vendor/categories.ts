// The "What do you do?" chips (flow 05 step 1) and the data-model category each one maps to.
export type ServiceCategory = "decor" | "activity" | "photography" | "cake" | "return_gift" | "rental";

export const VENDOR_CHIPS = [
  { id: "decor", label: "Decor", category: "decor", subtype: "decor" },
  { id: "balloons", label: "Balloons", category: "decor", subtype: "balloons" },
  { id: "slime_crafts", label: "Slime and crafts", category: "activity", subtype: "slime_crafts" },
  { id: "face_painting", label: "Face painting", category: "activity", subtype: "face_painting" },
  { id: "photography", label: "Photography", category: "photography", subtype: "photography" },
  { id: "cakes", label: "Cakes", category: "cake", subtype: "cakes" },
  { id: "return_gifts", label: "Return gifts", category: "return_gift", subtype: "return_gifts" },
  { id: "rentals", label: "Rentals", category: "rental", subtype: "rentals" },
] as const satisfies readonly { id: string; label: string; category: ServiceCategory; subtype: string }[];

/** Not a chip: what Mia saves when a vendor types an activity no chip covers ("magician"). */
export const OTHER_ACTIVITY = { id: "other_activity", label: "Kids' activity", category: "activity", subtype: "other_activity" } as const;

export const VENDOR_CATEGORY_IDS: [string, ...string[]] = [OTHER_ACTIVITY.id, ...VENDOR_CHIPS.map((c) => c.id)];

const ALL = [...VENDOR_CHIPS, OTHER_ACTIVITY];

export function categoryOf(id: string): { category: ServiceCategory; subtype: string } {
  const c = ALL.find((x) => x.id === id);
  if (!c) throw new Error(`unknown vendor category ${id}`);
  return { category: c.category, subtype: c.subtype };
}

export function categoryLabel(id: string): string {
  return ALL.find((x) => x.id === id)?.label ?? id;
}
