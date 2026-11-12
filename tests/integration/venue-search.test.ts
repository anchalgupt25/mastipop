// find_venues with a scripted search response: only venues backed by a search result survive,
// and they're saved for the founder to review.
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { FakeModelProvider, MemoryModelLog } from "@/mia";
import { searchVenues } from "@/intake/venue-search";
import { FakeClock } from "@/time";
import { testDb } from "./db";

const { db, close } = testDb();
afterAll(close);

const tag = Math.random().toString(36).slice(2, 8);
const real = `https://fremont.example.gov/parks/lake-elizabeth-${tag}`;

const response = {
  text: JSON.stringify({
    venues: [
      { name: `Lake Elizabeth picnic area ${tag}`, type: "park", area: "Fremont", phone: "(510) 555-0100", booking_link: null, indoor_outdoor: "outdoor", notes: null, source_url: real },
      { name: "Invented Hall", type: "party_room", area: "Fremont", phone: "(510) 555-0199", booking_link: null, indoor_outdoor: "indoor", notes: null, source_url: "https://not-in-results.example/hall" },
    ],
  }),
  stopReason: "end_turn",
  content: [
    { type: "server_tool_use", id: "s1", name: "web_search", input: { query: "party venues 94538" } },
    { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: real, title: "Lake Elizabeth", encrypted_content: "x", page_age: null }] },
  ],
};

describe("searchVenues", () => {
  it("keeps only venues from the search results and saves them as web-found", async () => {
    const provider = new FakeModelProvider({ "host.venue_search": response });
    const out = await searchVenues(
      { provider, log: new MemoryModelLog(), db, clock: new FakeClock(new Date("2026-11-12T18:00:00Z")) },
      { zip: "94538", indoor_outdoor: "outdoor", guests: 35, time_of_day: "afternoon", date: "2027-01-16" },
    );
    expect(out.venues.map((v) => v.name)).toEqual([`Lake Elizabeth picnic area ${tag}`]);
    expect(out.coveredBackupNeeded).toBe(true);
    expect(JSON.stringify(provider.calls[0].messages)).toMatch(/covered or indoor/);
    const rows = await db.execute(sql`select name, source, zip from venues where source_url = ${real}`);
    expect(rows).toEqual([{ name: `Lake Elizabeth picnic area ${tag}`, source: "web", zip: "94538" }]);
  });

  it("returns nothing (not an error) when the model's answer isn't valid JSON", async () => {
    const provider = new FakeModelProvider({ "host.venue_search": { text: "sorry", stopReason: "end_turn", content: [] } });
    const out = await searchVenues({ provider, log: new MemoryModelLog(), db, clock: new FakeClock(new Date()) }, { zip: "94538", indoor_outdoor: "indoor", guests: 20, time_of_day: "morning" });
    expect(out.venues).toEqual([]);
  });
});
