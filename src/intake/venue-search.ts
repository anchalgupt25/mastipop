// find_venues: Claude's web search finds party venues near the host's ZIP. Code keeps only venues
// whose source page appeared in the search results, saves them for the founder to review, and
// returns at most 5.
import { sql } from "drizzle-orm";
import type { Database } from "@/db";
import { venues } from "@/db/schema";
import { callModel, type ModelLog, type ModelProvider } from "@/mia";
import type { Clock } from "@/time";
import { filterVenuesToSources, type FoundVenue } from "./venues";

const SYSTEM = `You find real party venues for a family planning a kid's party. Use web search. Return only places you found on a web page in this search: city park picnic areas and shelters that take reservations, community centre or clubhouse rooms that allow outside guests, party rooms and play spaces. For each, give its phone number or booking page exactly as published, and the URL of the page you found it on as source_url. Never add a place, phone number or link that isn't on a page you found. Prefer official city, park district and venue pages.`;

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
  const ask = `Find 3 to 5 places for a kids' party near ZIP ${input.zip} in California: about ${input.guests} guests, ${input.time_of_day}, ${input.indoor_outdoor} preferred.${
    coveredBackupNeeded ? " Include at least one covered or indoor option, since it may rain." : ""
  }`;

  const messages: unknown[] = [{ role: "user", content: ask }];
  const tools = [
    {
      type: "web_search_20260209",
      name: "web_search",
      max_uses: 4,
      user_location: { type: "approximate", country: "US", region: "California", timezone: "America/Los_Angeles" },
    },
  ];

  const urls: string[] = [];
  let text = "";
  for (let i = 0; i < 3; i++) {
    const out = await callModel("host", "venue_search", { system: SYSTEM, messages, tools, outputSchema: SCHEMA, maxTokens: 4000 }, deps);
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
  const kept = filterVenuesToSources(parsed.venues ?? [], urls)
    .filter((v) => v.phone || v.booking_link)
    .slice(0, 5)
    .map((v) => ({ ...v, phone: v.phone ?? undefined, booking_link: v.booking_link ?? undefined, notes: v.notes ?? undefined }));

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
        target: venues.sourceUrl,
        targetWhere: sql`${venues.sourceUrl} is not null`,
        set: { name: v.name, phone: v.phone, bookingLink: v.booking_link, foundAt: deps.clock.now() },
      });
  }
  return { venues: kept, coveredBackupNeeded };
}
