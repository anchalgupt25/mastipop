// Chip choices on the waitlist forms (docs/flows/01-waitlist-site.md).
export const HOST_CITIES = ["Fremont", "San Jose", "Milpitas", "Sunnyvale", "Other"] as const;
// Food and venues are out of the alpha, so they're not offered.
export const VENDOR_CATEGORIES = [
  "Balloons & decor",
  "Cakes & desserts",
  "Kids' activities",
  "Party games",
  "Crafts & workshops",
  "Entertainers",
  "Face painting & henna",
  "Photo & video",
  "Return gifts",
  "Rentals",
] as const;
