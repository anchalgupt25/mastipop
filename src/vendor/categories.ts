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

/**
 * "What have you done before?" options per kind of work (flow 05 step 1b), so new party requests can go to
 * the pros who do that kind of thing. Pros can also type their own; those are kept as typed.
 */
export const SPECIALTIES: Record<string, readonly { id: string; label: string }[]> = {
  decor: [
    { id: "backdrops", label: "Backdrops" },
    { id: "full_venue", label: "Full venue decor" },
    { id: "table_centrepieces", label: "Table centrepieces" },
    { id: "entrance_boards", label: "Entrance and welcome boards" },
    { id: "cake_table", label: "Cake table styling" },
    { id: "props_cutouts", label: "Themed props and cut-outs" },
    { id: "ceiling_drapes", label: "Ceiling and drapes" },
    { id: "outdoor", label: "Outdoor setups" },
  ],
  balloons: [
    { id: "garlands_arches", label: "Garlands and arches" },
    { id: "balloon_walls", label: "Balloon walls" },
    { id: "bouquets_centrepieces", label: "Bouquets and centrepieces" },
    { id: "sculptures", label: "Sculptures and characters" },
    { id: "ceiling_balloons", label: "Ceiling balloons" },
    { id: "custom_printed", label: "Custom or printed balloons" },
  ],
  slime_crafts: [
    { id: "slime", label: "Slime making" },
    { id: "craft_workshops", label: "Craft workshops" },
    { id: "painting", label: "Painting and canvas" },
    { id: "plush", label: "Plush toy making" },
    { id: "colouring", label: "Colouring and activity books" },
    { id: "jewellery", label: "Bead and jewellery making" },
  ],
  face_painting: [
    { id: "face_painting", label: "Face painting" },
    { id: "henna", label: "Henna" },
    { id: "glitter_tattoos", label: "Glitter tattoos" },
    { id: "hair_glitter", label: "Hair braids and glitter" },
  ],
  photography: [
    { id: "event_photos", label: "Party photos" },
    { id: "video", label: "Video" },
    { id: "photo_booth", label: "Photo booth" },
    { id: "reels", label: "Same-day reels" },
    { id: "maternity", label: "Maternity and baby shower shoots" },
  ],
  cakes: [
    { id: "theme_cakes", label: "Theme cakes" },
    { id: "cupcakes", label: "Cupcakes" },
    { id: "dessert_tables", label: "Dessert tables" },
    { id: "cake_pops_cookies", label: "Cake pops and cookies" },
    { id: "eggless", label: "Eggless" },
  ],
  return_gifts: [
    { id: "theme_made", label: "Made to the party theme" },
    { id: "ready_packs", label: "Ready-made gift packs" },
    { id: "personalised", label: "Personalised with names" },
    { id: "handmade", label: "Handmade" },
  ],
  rentals: [
    { id: "bounce_houses", label: "Bounce houses" },
    { id: "tables_chairs", label: "Tables and chairs" },
    { id: "kids_furniture", label: "Kids' tables and chairs" },
    { id: "tents", label: "Tents and canopies" },
    { id: "props_frames", label: "Props and photo frames" },
  ],
};

export function specialtyLabel(chip: string, id: string): string {
  return SPECIALTIES[chip]?.find((s) => s.id === id)?.label ?? id;
}

/** "What would make MastiPop worth it for you?" (flow 05 step 0b). Pros can also type their own. */
export const MOTIVATIONS = [
  { id: "more_bookings", label: "More bookings" },
  { id: "quiet_weeks", label: "Filling quieter weeks" },
  { id: "creative_parties", label: "Bigger, more creative parties" },
  { id: "less_back_and_forth", label: "Less back-and-forth with clients" },
  { id: "paid_on_time", label: "Getting paid on time" },
  { id: "new_families", label: "Reaching new families and areas" },
  { id: "steady_income", label: "Steady, reliable income" },
] as const;
