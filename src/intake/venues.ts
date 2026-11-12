// Venues Mia finds by web search. Code keeps only those whose source page actually appeared
// in the search results, so Mia can't present a venue (or a phone number) she made up.
export interface FoundVenue {
  name: string;
  type?: string;
  area?: string;
  phone?: string;
  booking_link?: string;
  indoor_outdoor?: "indoor" | "outdoor" | "both";
  notes?: string;
  source_url: string;
}

function normalise(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    u.search = "";
    return `${u.protocol}//${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return "";
  }
}

export function filterVenuesToSources<T extends { source_url: string }>(venues: T[], searchResultUrls: string[]): T[] {
  const allowed = new Set(searchResultUrls.map(normalise).filter(Boolean));
  return venues.filter((v) => v.source_url && allowed.has(normalise(v.source_url)));
}
