// The host side's six party areas (intake priorities) and the pro side's service categories
// (vendor_services.category) are the same six things under two sets of names.
import type { Category } from "@/intake/fields";
import type { ServiceCategory } from "@/vendor/categories";

export const AREA_TO_SERVICE: Record<Category, ServiceCategory> = {
  decor: "decor",
  cake: "cake",
  activities: "activity",
  photography: "photography",
  return_gifts: "return_gift",
  rentals: "rental",
};

/** What the host reads for each line. */
export const AREA_LABEL: Record<Category, string> = {
  decor: "Decor",
  cake: "Cake",
  activities: "Activity",
  photography: "Photos",
  return_gifts: "Return gifts",
  rentals: "Rentals",
};

/**
 * Host activity ids (config/activities.json) → the pro specialty that covers them
 * (src/vendor/categories.ts SPECIALTIES.activities).
 */
export const ACTIVITY_TO_SPECIALTY: Record<string, string> = {
  face_painting: "face_painting",
  balloon_twisting: "balloon_twisting",
  games_host: "party_games",
  treasure_hunt: "party_games",
  sports_coach: "party_games",
  baby_shower_games: "party_games",
  magic_show: "magic",
  puppet_show: "shows",
  science_show: "shows",
  bubble_show: "shows",
  storytelling: "shows",
  animal_visit: "shows",
  slime_making: "slime",
  craft_station: "craft_workshops",
  colouring_book: "craft_workshops",
  plush_buddy: "craft_workshops",
  sand_art: "craft_workshops",
  cupcake_decorating: "craft_workshops",
  dance_party: "music_dance",
  music_movement: "music_dance",
  glitter_tattoos: "glitter_tattoos",
  henna: "henna",
};
