// Venue ZIP → city, for the service-area cities in config (vendor_onboarding.service_area_cities).
// Used to check a pro serves the venue (business-rules §1.4 rule 8). A ZIP not listed here gives
// null, and only pros who work by distance rather than a city list are matched then.
const ZIPS: Record<string, string[]> = {
  "San Jose": ["95110", "95111", "95112", "95113", "95116", "95117", "95118", "95119", "95120", "95121", "95122", "95123", "95124", "95125", "95126", "95127", "95128", "95129", "95130", "95131", "95132", "95133", "95134", "95135", "95136", "95138", "95139", "95148"],
  Fremont: ["94536", "94538", "94539", "94555"],
  Milpitas: ["95035"],
  "Santa Clara": ["95050", "95051", "95054"],
  Sunnyvale: ["94085", "94086", "94087", "94089"],
  Cupertino: ["95014"],
  "Mountain View": ["94040", "94041", "94043"],
  "Palo Alto": ["94301", "94303", "94304", "94306"],
  "Redwood City": ["94061", "94062", "94063", "94065"],
  "San Mateo": ["94401", "94402", "94403", "94404"],
  "San Francisco": ["94102", "94103", "94104", "94105", "94107", "94108", "94109", "94110", "94111", "94112", "94114", "94115", "94116", "94117", "94118", "94121", "94122", "94123", "94124", "94127", "94129", "94130", "94131", "94132", "94133", "94134", "94158"],
  Oakland: ["94601", "94602", "94603", "94605", "94606", "94607", "94609", "94610", "94611", "94612", "94618", "94619", "94621"],
  Berkeley: ["94702", "94703", "94704", "94705", "94707", "94708", "94709", "94710"],
  Hayward: ["94541", "94542", "94544", "94545"],
  "Union City": ["94587"],
  Newark: ["94560"],
  Pleasanton: ["94566", "94588"],
  Dublin: ["94568"],
  "San Ramon": ["94582", "94583"],
  "Walnut Creek": ["94595", "94596", "94597", "94598"],
};

const BY_ZIP = new Map(Object.entries(ZIPS).flatMap(([city, zips]) => zips.map((z) => [z, city] as const)));

export function cityForZip(zip: string | null | undefined): string | null {
  return zip ? (BY_ZIP.get(zip.trim()) ?? null) : null;
}

export const ZIP_CITIES = Object.keys(ZIPS);
