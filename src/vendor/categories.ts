// What a pro does, in two layers (flow 05 steps 1 and 1b): first their area of expertise (the chips at
// step 1, one per data-model service category), then, inside each, what they've done and would love to try.
export type ServiceCategory = "decor" | "activity" | "photography" | "cake" | "return_gift" | "rental" | "makeup" | "hair";

export const VENDOR_CHIPS = [
  { id: "decor", label: "Decoration", category: "decor", subtype: "decor" },
  { id: "activities", label: "Activities and games", category: "activity", subtype: "activities" },
  { id: "photography", label: "Photo and video", category: "photography", subtype: "photography" },
  { id: "cakes", label: "Cakes and desserts", category: "cake", subtype: "cakes" },
  { id: "return_gifts", label: "Return gifts", category: "return_gift", subtype: "return_gifts" },
  { id: "rentals", label: "Rentals", category: "rental", subtype: "rentals" },
  { id: "makeup", label: "Party makeup", category: "makeup", subtype: "makeup" },
  { id: "hair", label: "Party hair styling", category: "hair", subtype: "hair" },
] as const satisfies readonly { id: string; label: string; category: ServiceCategory; subtype: string }[];

/**
 * Areas done at the pro's own place (a home parlor), before the party: the host and family go to them.
 * No travel fee; the host sees the pro's city in the package and the address only after booking.
 */
export const STUDIO_AREAS = ["makeup", "hair"] as const;
export const isStudioArea = (chip: string) => (STUDIO_AREAS as readonly string[]).includes(chip);

export const VENDOR_CATEGORY_IDS: [string, ...string[]] = VENDOR_CHIPS.map((c) => c.id) as [string, ...string[]];

export function categoryOf(id: string): { category: ServiceCategory; subtype: string } {
  const c = VENDOR_CHIPS.find((x) => x.id === id);
  if (!c) throw new Error(`unknown expertise ${id}`);
  return { category: c.category, subtype: c.subtype };
}

export function categoryLabel(id: string): string {
  return VENDOR_CHIPS.find((x) => x.id === id)?.label ?? id;
}

/** Whether a pro offers this area, and (optionally) has done this specialty in it. */
export function doesWork(p: { categories: string[]; specialties: Record<string, string[]> }, area: string, specialty?: string): boolean {
  if (!p.categories.includes(area)) return false;
  return specialty === undefined || (p.specialties[area] ?? []).includes(specialty);
}

/**
 * Step 1b, per area of expertise: what they've done (and, from the same list, what they'd love to try), so
 * new party requests go to the pros who do that kind of thing. Pros can also type their own words.
 */
export const SPECIALTIES: Record<string, readonly { id: string; label: string }[]> = {
  decor: [
    { id: "balloon_garlands", label: "Balloon garlands and arches" },
    { id: "balloon_walls", label: "Balloon walls and ceilings" },
    { id: "balloon_bouquets", label: "Balloon bouquets and sculptures" },
    { id: "florals", label: "Fresh or silk flowers" },
    { id: "mixed", label: "Mixed balloons and flowers" },
    { id: "backdrops", label: "Backdrops" },
    { id: "full_venue", label: "Full venue decor" },
    { id: "entrance_boards", label: "Entrance and welcome boards" },
    { id: "table_centrepieces", label: "Table centrepieces" },
    { id: "cake_table", label: "Cake table styling" },
    { id: "mandap_stage", label: "Mandap and stage decor" },
    { id: "draping_lights", label: "Draping and lights" },
    { id: "props_cutouts", label: "Themed props and cut-outs" },
  ],
  activities: [
    { id: "slime", label: "Slime making" },
    { id: "craft_workshops", label: "Craft workshops" },
    { id: "painting", label: "Painting and canvas" },
    { id: "face_painting", label: "Face painting" },
    { id: "henna", label: "Henna" },
    { id: "glitter_tattoos", label: "Glitter tattoos" },
    { id: "party_games", label: "Party games and hosting" },
    { id: "magic", label: "Magic shows" },
    { id: "shows", label: "Puppet, bubble or science shows" },
    { id: "music_dance", label: "Music and dance" },
    { id: "balloon_twisting", label: "Balloon twisting" },
    { id: "characters", label: "Character visits" },
  ],
  photography: [
    { id: "event_photos", label: "Party photos" },
    { id: "video", label: "Video" },
    { id: "photo_booth", label: "Photo booth" },
    { id: "reels", label: "Same-day reels" },
    { id: "maternity", label: "Maternity and baby shower shoots" },
    { id: "drone", label: "Drone shots" },
  ],
  cakes: [
    { id: "theme_cakes", label: "Theme cakes" },
    { id: "cupcakes", label: "Cupcakes" },
    { id: "dessert_tables", label: "Dessert tables" },
    { id: "cake_pops_cookies", label: "Cake pops and cookies" },
    { id: "mithai", label: "Indian sweets" },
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
    { id: "backdrop_stands", label: "Backdrop stands and arches" },
    { id: "props_frames", label: "Props and photo frames" },
  ],
  makeup: [
    { id: "party_makeup", label: "Party makeup" },
    { id: "festive_makeup", label: "Festive and traditional looks" },
    { id: "bridal_makeup", label: "Bridal makeup" },
    { id: "saree_draping", label: "Saree and dupatta draping" },
    { id: "kids_makeup", label: "Kids' makeup" },
    { id: "airbrush", label: "Airbrush makeup" },
  ],
  hair: [
    { id: "party_hairstyles", label: "Party hairstyles" },
    { id: "braids_buns", label: "Braids and buns" },
    { id: "blowdry_curls", label: "Blow-dry and curls" },
    { id: "hair_flowers", label: "Flowers and hair accessories" },
    { id: "kids_hairstyles", label: "Kids' hairstyles" },
  ],
};

export function specialtyLabel(chip: string, id: string): string {
  return SPECIALTIES[chip]?.find((s) => s.id === id)?.label ?? id;
}

/** Step 1c, asked once: the kinds of events they've done, so requests beyond kids' parties can reach them. */
export const EVENT_TYPES = [
  { id: "kids_birthdays", label: "Kids' birthdays" },
  { id: "baby_showers", label: "Baby showers" },
  { id: "bridal_showers", label: "Bridal showers" },
  { id: "indian_festivals", label: "Indian festivals, like Diwali, Holi or Ganesh Chaturthi" },
  { id: "pujas", label: "Pujas and griha pravesh" },
  { id: "wedding_events", label: "Mehndi, sangeet and haldi" },
  { id: "weddings", label: "Weddings" },
  { id: "corporate", label: "Corporate events" },
  { id: "community", label: "School and community events" },
] as const;

/** Step 0, the opening tap: how long they've been making parties special. */
export const EXPERIENCE = [
  { id: "starting", label: "Just getting started" },
  { id: "1_3", label: "1 to 3 years" },
  { id: "3_10", label: "3 to 10 years" },
  { id: "10_plus", label: "More than 10 years" },
] as const;

/** "What would make MastiPop worth it for you?" (flow 05 step 0b). Pros can also type their own. */
export const MOTIVATIONS = [
  { id: "more_bookings", label: "More bookings" },
  { id: "quiet_weeks", label: "Filling quieter weeks" },
  { id: "creative_parties", label: "Bigger, more creative parties" },
  { id: "less_back_and_forth", label: "Less back-and-forth with clients" },
  { id: "paid_on_time", label: "Getting paid on time" },
  { id: "new_clients", label: "Reaching new clients and areas" },
  { id: "steady_income", label: "Steady, reliable income" },
] as const;
