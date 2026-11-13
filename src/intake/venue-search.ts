// find_venues: Claude's web search finds venues for the occasion near the host's ZIP. Code keeps only venues
// whose source page appeared in the search results, saves them for the founder to review, and
// returns at most 5.
import { sql } from "drizzle-orm";
import type { Database } from "@/db";
import { venues } from "@/db/schema";
import { callModel, type ModelLog, type ModelProvider } from "@/mia";
import type { Clock } from "@/time";
import { filterVenuesToSources, type FoundVenue } from "./venues";

// What to look for depends on the occasion: a baby shower is mostly adults, a birthday is for kids.
const KINDS: Record<VenueSearchInput["occasion"], { label: string; places: string; breadth: string }> = {
  birthday: {
    label: "a kid's birthday party",
    places:
      "city park picnic areas and shelters that take reservations, community centre or clubhouse rooms that allow outside guests, party rooms and play spaces",
    breadth: "city or park district party rooms and community centres, park picnic shelters, kids' party venues and play spaces",
  },
  baby_shower: {
    label: "a baby shower (mostly adults, a relaxed decorated setting)",
    places:
      "community centre or clubhouse event rooms, banquet and event halls, restaurant private dining rooms (Indian restaurants with party halls are a good fit), tea rooms, and covered garden or park pavilions. Not kids' play venues such as gyms, trampoline or bounce parks, bowling or arcades",
    breadth: "community centre and clubhouse event rooms, banquet or event halls, restaurant private dining or party halls",
  },
  other: {
    label: "a family celebration",
    places: "community centre or clubhouse event rooms, event halls, restaurant private dining rooms and park pavilions that take reservations",
    breadth: "community centre and clubhouse rooms, event halls, restaurant private dining rooms",
  },
};

const system = (k: (typeof KINDS)[keyof typeof KINDS]) =>
  `You find real venues for a family planning ${k.label}. Use web search. Return only places you found on a web page in this search: ${k.places}. Aim for breadth, not depth: run a separate search for each kind of place (${k.breadth}) rather than reading one place in detail. Return 3 to 5 different places (not the same place twice), mixing types where you can. For each, give the URL of the page you found it on as source_url, preferring the official page where people book it (city, park district or the venue's own site). Give a phone number or booking page only if it appears in what you found; otherwise null. Never add a place, phone number or link that isn't on a page you found. notes: one short sentence (under 25 words) about the place itself, such as capacity or features. Never mention your search, your limits or this request in notes. indoor_outdoor: say "both" only when the place has both a usable indoor room and outdoor space.`;

const SCHEMA = {
  type: "object",
  properties: {
    venues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          type: { type: "string", enum: ["park", "community_room", "clubhouse", "party_room", "play_space", "other"] },
          area: { type: "string" },
          phone: { type: ["string", "null"] },
          booking_link: { type: ["string", "null"] },
          indoor_outdoor: { type: "string", enum: ["indoor", "outdoor", "both"] },
          notes: { type: ["string", "null"] },
          source_url: { type: "string" },
        },
        required: ["name", "type", "area", "phone", "booking_link", "indoor_outdoor", "notes", "source_url"],
        additionalProperties: false,
      },
    },
  },
  required: ["venues"],
  additionalProperties: false,
};

export interface VenueSearchInput {
  zip: string;
  occasion: "birthday" | "baby_shower" | "other";
  indoor_outdoor: string;
  guests: number;
  time_of_day: string;
  /** Party month, to add a covered backup for outdoor dates from Nov to Mar. */
  date?: string;
}

export async function searchVenues(
  deps: { provider: ModelProvider; log: ModelLog; db: Database; clock: Clock },
  input: VenueSearchInput,
): Promise<{ venues: FoundVenue[]; coveredBackupNeeded: boolean }> {
  const month = input.date ? Number(input.date.slice(5, 7)) : 0;
  const coveredBackupNeeded = input.indoor_outdoor !== "indoor" && (month >= 11 || (month >= 1 && month <= 3));
  const kind = KINDS[input.occasion] ?? KINDS.other;
  const where = input.indoor_outdoor === "indoor" ? "indoor only" : input.indoor_outdoor === "outdoor" ? "outdoor preferred" : "indoor or outdoor";
  const ask = `Find 3 to 5 places for ${kind.label} near ZIP ${input.zip} in California: about ${input.guests} guests, ${input.time_of_day}, ${where}.${
    coveredBackupNeeded ? " Include at least one covered or indoor option, since it may rain." : ""
  }`;

  const messages: unknown[] = [{ role: "user", content: ask }];
  const tools = [
    {
      type: "web_search_20260209",
      name: "web_search",
      max_uses: 8,
      user_location: { type: "approximate", country: "US", region: "California", timezone: "America/Los_Angeles" },
    },
  ];

  const urls: string[] = [];
  let text = "";
  for (let i = 0; i < 3; i++) {
    const out = await callModel("host", "venue_search", { system: system(kind), messages, tools, outputSchema: SCHEMA, maxTokens: 4000 }, deps);
    for (const block of (out.content ?? []) as { type: string; content?: unknown }[]) {
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content as { url?: string }[]) if (r.url) urls.push(r.url);
      }
    }
    text = out.text;
    if (out.stopReason !== "pause_turn") break;
    messages.push({ role: "assistant", content: out.content });
  }

  let parsed: { venues: FoundVenue[] } = { venues: [] };
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { venues: [] };
  }
  // Every kept venue has its source page; with no separate phone or booking link, that page is where to book.
  const seen = new Set<string>();
  // Code holds the host to their indoor/outdoor choice ("both" always fits; an indoor backup is allowed when rain is likely).
  const fitsSetting = (v: FoundVenue) =>
    input.indoor_outdoor === "indoor" ? v.indoor_outdoor !== "outdoor" : input.indoor_outdoor === "outdoor" && !coveredBackupNeeded ? v.indoor_outdoor !== "indoor" : true;
  const kept = filterVenuesToSources(parsed.venues ?? [], urls)
    .filter(fitsSetting)
    .filter((v) => !seen.has(v.name.toLowerCase()) && seen.add(v.name.toLowerCase()))
    .slice(0, 5)
    .map((v) => ({ ...v, phone: v.phone ?? undefined, booking_link: v.booking_link ?? undefined, notes: firstSentence(v.notes) }));

  for (const v of kept) {
    await deps.db
      .insert(venues)
      .values({
        name: v.name,
        type: v.type,
        area: v.area,
        zip: input.zip,
        indoorOutdoor: v.indoor_outdoor,
        phone: v.phone,
        bookingLink: v.booking_link,
        notes: v.notes,
        source: "web",
        sourceUrl: v.source_url,
        foundAt: deps.clock.now(),
      })
      .onConflictDoUpdate({
        target: [venues.sourceUrl, venues.name],
        targetWhere: sql`${venues.sourceUrl} is not null`,
        set: { phone: v.phone, bookingLink: v.booking_link, foundAt: deps.clock.now() },
      });
  }
  return { venues: kept, coveredBackupNeeded };
}

/** Keep a venue note to one short sentence about the place. */
function firstSentence(note: string | null | undefined): string | undefined {
  const s = note?.trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? note?.trim();
  return s ? s.slice(0, 200) : undefined;
}
