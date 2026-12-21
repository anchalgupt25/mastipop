import "server-only";
// Wiring for the pro calendar (flow 11): Google set up from env, the real fetch, the site's address.
import { config } from "@/config";
import type { Database } from "@/db";
import { systemClock } from "@/time";
import { googleSetup, type Fetch, type GoogleDeps } from "@/vendor/google-calendar";

/** The address links point at: NEXT_PUBLIC_SITE_URL when set (live), else where the request came in (dev). */
export function siteOrigin(h: { get(name: string): string | null }): string {
  const fixed = process.env.NEXT_PUBLIC_SITE_URL;
  if (fixed) return fixed.replace(/\/$/, "");
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export const realFetch: Fetch = (url, init) => fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15_000) });

/** Google deps for this build, or null when the Google keys aren't set (then Connect says it isn't on yet). */
export function googleDeps(db: Database, origin: string): GoogleDeps | null {
  const google = googleSetup(process.env, origin);
  return google ? { db, clock: systemClock, config, google, fetch: realFetch } : null;
}
