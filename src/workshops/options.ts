// Choices on the /workshops sign-up (the founder's workshops-landing design). The labels are
// saved as they are, so the ops list and the CSV read the same words the visitor picked.
export const WORKSHOP_TEACH = [
  "Baking or cooking",
  "Kids' arts & crafts",
  "Sensory play or STEM",
  "Zumba, dance or yoga",
  "Music or guitar",
  "Art or painting",
  "Tutoring or languages",
  "Mom social & DIY",
  "Makeup, hair or beauty",
  "Something else",
] as const;

export const WORKSHOP_CITIES = [
  "Fremont",
  "San Jose",
  "Milpitas",
  "Sunnyvale",
  "Cupertino",
  "Santa Clara",
  "Pleasanton",
  "San Ramon",
  "Dublin",
  "Other Bay Area",
  "Outside Bay Area",
] as const;

/** "How much do you teach today?" */
export const WORKSHOP_STAGES = ["Not yet, I want to start", "A few classes so far", "Every week or more"] as const;

/** "What's hardest right now?" */
export const WORKSHOP_BLOCKERS = [
  "No social media following / reviews",
  "Making flyers or promoting it",
  "Chasing Venmo payments & RSVPs",
  "Waivers, allergies & liability",
  "Finding a park or clubhouse venue",
  "Filling classes every week",
  "Weekly admin and scheduling",
  "Something else",
] as const;

/** "Where would you host?" */
export const WORKSHOP_VENUES = ["My home", "Park or clubhouse", "Studio or rented space", "Not sure yet"] as const;
